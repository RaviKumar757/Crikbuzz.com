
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

    if (!email.trim() || !password.trim()) {
      setError("Please enter email and password");
      return;
    }

    if (!isLogin && !name.trim()) {
      setError("Please enter your name");
      return;
    }

    try {
      setLoading(true);

      const userData = isLogin
        ? await loginUser({ email, password })
        : await signupUser({ name, email, password });

      // Save login token
      localStorage.setItem("token", userData.token);

      // Update App user state
      onSuccess(userData.user);

      // Close modal
      onClose();

    } catch (err) {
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
        <button className="close-btn" onClick={onClose}>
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
            />
          )}

          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <input
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && <p className="auth-error">{error}</p>}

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
          {isLogin ? "Don't have an account?" : "Already have an account?"}

          <button
            type="button"
            onClick={() => {
              setIsLogin(!isLogin);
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
