import { useEffect, useReducer } from "react";
import { initialState, reducer, symbols } from "./calculator.js";

const BUTTONS = [
  { key: "Escape", label: "C", className: "wide" },
  { key: "Backspace", label: "⌫", ariaLabel: "Delete last digit" },
  { key: "/", label: "÷", className: "operator" },
  { key: "7" }, { key: "8" }, { key: "9" },
  { key: "*", label: "×", className: "operator" },
  { key: "4" }, { key: "5" }, { key: "6" },
  { key: "-", label: "−", className: "operator" },
  { key: "1" }, { key: "2" }, { key: "3" },
  { key: "+", className: "operator" },
  { key: "0", className: "wide" },
  { key: "." },
  { key: "=", className: "operator" },
];

// Shrinks long numbers so they fit the 280px wide display.
function displayFontSize(text) {
  return Math.min(40, Math.floor(460 / text.length));
}

export default function App() {
  const [state, press] = useReducer(reducer, initialState);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Enter on a button chosen with Tab should press that button, not "="
      if (event.key === "Enter" && event.target.closest("button")) return;
      const key = event.key === "Enter" ? "=" : event.key;
      if (BUTTONS.some((button) => button.key === key)) {
        event.preventDefault();
        press(key);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <main className="calculator">
      <div className="history">
        {state.operator && `${state.previous} ${symbols[state.operator]}`}
      </div>
      <div className="display" role="status" style={{ fontSize: displayFontSize(state.current) }}>
        {state.current}
      </div>
      {/* Mouse clicks don't take focus, so Enter still means "=" after clicking */}
      <div className="keys" onMouseDown={(event) => event.preventDefault()}>
        {BUTTONS.map(({ key, label = key, className, ariaLabel }) => (
          <button key={key} type="button" className={className} aria-label={ariaLabel} onClick={() => press(key)}>
            {label}
          </button>
        ))}
      </div>
    </main>
  );
}
