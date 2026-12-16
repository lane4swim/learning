// Lint fixture (TC-103): must be reported because ADR-010 bans useState/useReducer.
import { useReducer, useState } from 'preact/hooks';

export function Counter() {
  const [n, setN] = useState(0);
  const [m, dispatch] = useReducer((s: number, a: number) => s + a, 0);
  return (
    <button
      type="button"
      onClick={() => {
        setN(n + 1);
        dispatch(1);
      }}
    >
      {n + m}
    </button>
  );
}
