// The calculator's rules, kept separate from the screen.

export const symbols = { "+": "+", "-": "−", "*": "×", "/": "÷" };

export const initialState = {
  current: "0", // number on screen
  previous: null, // first number
  operator: null, // + - * /
  startNew: true, // true when the next digit starts a new number
};

const MAX_DIGITS = 15; // the most digits a JavaScript number always keeps exactly

// How many digits a number has after the decimal point (also handles 1e-7).
function decimalPlaces(number) {
  const [digits, exponent = 0] = String(number).split("e");
  const decimals = (digits.split(".")[1] || "").length;
  return Math.min(100, Math.max(0, decimals - Number(exponent)));
}

function calculate({ current, previous, operator }) {
  const a = previous;
  const b = Number(current);
  let result;
  if (operator === "+") result = a + b;
  if (operator === "-") result = a - b;
  if (operator === "*") result = a * b;
  if (operator === "/") result = a / b;

  if (!Number.isFinite(result)) return { ...initialState, current: "Error" };

  // Rounding fixes results like 0.1 + 0.2 = 0.30000000000000004.
  // A sum or difference never has more decimal places than its inputs.
  if (operator === "+" || operator === "-") {
    result = Number(result.toFixed(Math.max(decimalPlaces(a), decimalPlaces(b))));
  }
  return { ...initialState, current: String(Number(result.toPrecision(MAX_DIGITS))) };
}

// Takes the current state and the key pressed, and returns the next state.
export function reducer(state, key) {
  if (state.current === "Error") state = initialState;
  const { current, operator, startNew } = state;

  if (/^[0-9]$/.test(key)) {
    if (startNew || current === "0") return { ...state, current: key, startNew: false };
    return current.length < MAX_DIGITS ? { ...state, current: current + key } : state;
  }

  if (key === ".") {
    if (startNew) return { ...state, current: "0.", startNew: false };
    return current.includes(".") ? state : { ...state, current: current + "." };
  }

  if (key in symbols) {
    const next = operator && !startNew ? calculate(state) : state; // allows 2 + 3 + 4
    if (next.current === "Error") return next;
    return { ...next, previous: Number(next.current), operator: key, startNew: true };
  }

  if (key === "=") return operator ? calculate(state) : state;
  if (key === "Backspace") return startNew ? state : { ...state, current: current.slice(0, -1) || "0" };
  if (key === "Escape") return initialState;
  return state;
}
