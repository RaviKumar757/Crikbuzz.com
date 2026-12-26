
import { useState } from "react";
import { signupUser, loginUser } from "../services/authApi";
import "./AuthModal.css";

function AuthModal({ onClose, onSuccess }) {
  const [isLogin, setIsLogin] = useState(true);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password.trim()) {
      setError("Please enter email and password");
      return;
    }

    if (!isLogin && !cleanName) {
      setError("Please enter your name");
      return;
    }

    if (!isLogin && password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    try {
      setLoading(true);

      const payload = isLogin
        ? {
            email: cleanEmail,
            password
          }
        : {
            name: cleanName,
            email: cleanEmail,
            password
          };

      console.log("Auth Mode:", isLogin ? "Login" : "Signup");
      console.log("Auth Payload Fields:", Object.keys(payload));

      const userData = isLogin
        ? await loginUser(payload)
        : await signupUser(payload);

      if (!userData?.token || !userData?.user) {
        throw new Error("Invalid response from backend");
      }

      // Save authentication token
      localStorage.setItem("token", userData.token);

      // Update App user state
      if (typeof onSuccess === "function") {
        onSuccess(userData.user);
      }

      // Close modal
      if (typeof onClose === "function") {
        onClose();
      }

    } catch (err) {
      console.error("Authentication Failed:", err);
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="auth-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="close-btn"
          onClick={onClose}
          disabled={loading}
        >
          ×
        </button>

        <h2>{isLogin ? "Welcome Back" : "Create Account"}</h2>

        <p>
          {isLogin
            ? "Login to Krikbuzz Live"
            : "Join Krikbuzz Live"}
        </p>

        <form onSubmit={handleSubmit}>
          {!isLogin && (
            <input
              type="text"
              placeholder="Enter your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
            />
          )}

          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />

          <input
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isLogin ? "current-password" : "new-password"}
            minLength={6}
            required
          />

          {error && (
            <p className="auth-error">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="primary-btn"
            disabled={loading}
          >
            {loading
              ? "Please wait..."
              : isLogin
                ? "Login"
                : "Signup"}
          </button>
        </form>

        <p className="auth-switch">
          {isLogin
            ? "Don't have an account?"
            : "Already have an account?"}

          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setIsLogin((previous) => !previous);
              setError("");
            }}
          >
            {isLogin ? " Signup" : " Login"}
          </button>
        </p>
      </div>
    </div>
  );
}

export default AuthModal;
