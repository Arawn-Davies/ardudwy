"""A slow stage's result kept on disk under a hash of what it's made from, so a build that fails after it doesn't
make it again (the six counties' buildings are 48 minutes). Beside the tiles' cache (tilecache.py), not in git."""

import ast
import copy
import hashlib
import json
import tempfile
from collections.abc import Callable
from functools import lru_cache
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


@lru_cache(maxsize=None)
def _names(name: str, package: Path) -> tuple[dict[str, list[ast.stmt]], dict[str, tuple[str, str | None]]]:
    """A module's own top-level names, each with what defines it, and those it takes from the package's others."""
    defined: dict[str, list[ast.stmt]] = {}
    taken: dict[str, tuple[str, str | None]] = {}
    for node in ast.parse((package / f"{name}.py").read_bytes()).body:
        if isinstance(node, (ast.FunctionDef, ast.ClassDef)):
            defined.setdefault(node.name, []).append(node)
        elif isinstance(node, (ast.Assign, ast.AnnAssign, ast.AugAssign)):
            for target in node.targets if isinstance(node, ast.Assign) else [node.target]:
                for t in ast.walk(target):
                    if isinstance(t, ast.Name):
                        defined.setdefault(t.id, []).append(node)
        elif isinstance(node, ast.ImportFrom):
            taken.update(_taken(node, package))
    return defined, taken


def _taken(node: ast.ImportFrom, package: Path) -> dict[str, tuple[str, str | None]]:
    if node.level != 1:
        return {}
    if node.module:  # from .roads import x
        return {a.asname or a.name: (node.module, a.name) for a in node.names if (package / f"{node.module}.py").exists()}
    return {a.asname or a.name: (a.name, None) for a in node.names if (package / f"{a.name}.py").exists()}  # from . import roads


class _Bare(ast.NodeTransformer):
    """What runs, without what doesn't: no docstrings, no types."""

    def visit_FunctionDef(self, node):
        node.returns = None
        for a in [*node.args.posonlyargs, *node.args.args, *node.args.kwonlyargs, node.args.vararg, node.args.kwarg]:
            if a is not None:
                a.annotation = None
        if ast.get_docstring(node, clean=False) is not None:
            node.body = node.body[1:] or [ast.Pass()]
        return self.generic_visit(node)

    def visit_AnnAssign(self, node):
        node.annotation = ast.Constant(None)
        return self.generic_visit(node)


def code_reached(*roots: str, package: Path = PACKAGE) -> str:
    """A hash of the code these functions ("module.name") run: theirs, and every function and value of the package they
    reach, however deep. A comment, a docstring, a type, or a function beside them that they never call isn't in it: an
    edit there doesn't throw away what a county's build has kept (code_of, which takes whole modules, did: a line about
    neighbouring worlds had every tile of Wales built again)."""
    seen: dict[str, str] = {}
    todo = [tuple(r.split(".")) for r in roots]
    while todo:
        module, name = todo.pop()
        if f"{module}.{name}" in seen:
            continue
        defined, taken = _names(module, package)
        if name in taken:
            other, theirs = taken[name]
            if theirs is None:  # (a whole module, by its name: what's used of it isn't followed, so all of it)
                seen[f"{module}.{name}"] = code_of(other, package=package)
            else:
                todo.append((other, theirs))
            continue
        if name not in defined:
            if (module, name) in {tuple(r.split(".")) for r in roots}:
                raise ValueError(f"no {name} in {module}.py")
            continue
        nodes = [_Bare().visit(copy.deepcopy(n)) for n in defined[name]]
        seen[f"{module}.{name}"] = "".join(ast.dump(n, annotate_fields=False) for n in nodes)
        for node in nodes:
            for n in ast.walk(node):
                if isinstance(n, ast.Name):
                    todo.append((module, n.id))
                elif isinstance(n, ast.ImportFrom):
                    for other, theirs in _taken(n, package).values():
                        if theirs is not None:
                            todo.append((other, theirs))
                        else:
                            seen[f"{module}:{other}"] = code_of(other, package=package)
    h = hashlib.sha256()
    for name in sorted(seen):
        h.update(f"{name}\0{seen[name]}\0".encode())
    return h.hexdigest()


def digest(inputs):
    h = hashlib.sha256()
    for block in json.JSONEncoder(sort_keys=True, separators=(",", ":")).iterencode(inputs):
        h.update(block.encode())
    return h.hexdigest()


def kept(root: Path | None, name: str, inputs: list, make: Callable[[], list], quiet: bool = False) -> list:
    """make()'s result (anything JSON can write), or the one kept from an earlier run with the same `inputs`.
    Without a `root`, just made. `quiet`: one of thousands, not worth a line in the build's log."""
    if root is None:
        return make()
    path = Path(root) / "stages" / f"{name}-{digest(inputs)}.json"
    if path.exists():
        try:
            got = json.loads(path.read_text(encoding="utf-8"))
            if not quiet:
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


def kept_bytes(root: Path | None, name: str, inputs: list, make: Callable[[], bytes]) -> bytes:
    """kept(), for bytes (a county's trees: as JSON, gigabytes)."""
    if root is None:
        return make()
    path = Path(root) / "stages" / f"{name}-{digest(inputs)}.bin"
    if path.exists():
        return path.read_bytes()
    made = make()
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("wb", dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        f.write(made)
    tmp.replace(path)
    return made
