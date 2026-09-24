/** Dev-only route that fails on purpose, so the error boundary can be tested end to end. */
export default function Throw(): never {
  throw new Error("Deliberate test error from /dev/throw");
}
