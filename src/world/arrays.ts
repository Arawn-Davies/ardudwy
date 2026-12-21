/** Replace the first `count` items of `list` with `items`, in place, without spreading `items` into a call (a
 * county's half a million building footprints overflowed the browser's stack as splice(...items)). */
export function replaceFront<T>(list: T[], count: number, items: T[]): void {
  const rest = list.slice(count);
  list.length = 0;
  for (let i = 0; i < items.length; i++) list.push(items[i]);
  for (let i = 0; i < rest.length; i++) list.push(rest[i]);
}
