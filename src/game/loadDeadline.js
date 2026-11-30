// A rejected deadline is terminal for this document: classic scripts can have
// partially mutated globals, so recovery must reload rather than re-evaluate.
export function withLoadDeadline(promise, milliseconds, label) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}
