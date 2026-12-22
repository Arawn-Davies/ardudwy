"""A slow stage's result kept on disk under a hash of what it's made from, so a build that fails after it doesn't
make it again (the six counties' buildings are 48 minutes). Beside the tiles' cache (tilecache.py), not in git."""

import ast
import hashlib
import json
import tempfile
from collections.abc import Callable
from pathlib import Path

PACKAGE = Path(__file__).parent


def code_of(*modules: str, package: Path = PACKAGE) -> str:
    """A hash of these modules' code and of every module of the package they import, however deep."""
    seen: dict[str, bytes] = {}
    todo = list(modules)
    while todo:
        name = todo.pop()
        if name in seen:
            continue
        seen[name] = (package / f"{name}.py").read_bytes()
        for node in ast.walk(ast.parse(seen[name])):
            if isinstance(node, ast.ImportFrom) and node.level == 1:
                # `from .roads import x`, or `from . import roads`
                names = [node.module] if node.module else [a.name for a in node.names]
                todo.extend(n for n in names if (package / f"{n}.py").exists())
    h = hashlib.sha256()
    for name in sorted(seen):
        h.update(name.encode())
        h.update(seen[name])
    return h.hexdigest()


def digest(inputs):
    h = hashlib.sha256()
    for block in json.JSONEncoder(sort_keys=True, separators=(",", ":")).iterencode(inputs):
        h.update(block.encode())
    return h.hexdigest()


def kept(root: Path | None, name: str, inputs: list, make: Callable[[], list]) -> list:
    """make()'s result (anything JSON can write), or the one kept from an earlier run with the same `inputs`.
    Without a `root`, just made."""
    if root is None:
        return make()
    path = Path(root) / "stages" / f"{name}-{digest(inputs)}.json"
    if path.exists():
        try:
            got = json.loads(path.read_text(encoding="utf-8"))
            print(f"{name}: kept from an earlier run", flush=True)
            return got
        except ValueError:
            print(f"{name}: the kept file is damaged, made again", flush=True)
    made = make()
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8") as f:
        tmp = Path(f.name)
        json.dump(made, f, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(path)
    return made
