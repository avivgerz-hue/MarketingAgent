export function debounce(
  fn: Function,
  ms: number,
) {
  let t: number;
  return (...a: unknown[]) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}
