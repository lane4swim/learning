// Lint fixture (TC-103): the same ban applies to preact/compat.
import { useState } from 'preact/compat';

export function Toggle() {
  const [on, setOn] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setOn(!on);
      }}
    >
      {String(on)}
    </button>
  );
}
