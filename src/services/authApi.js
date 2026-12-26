
const ENV_API_URL = import.meta.env.VITE_API_URL;

// API URL fallback
const API_URL =
  ENV_API_URL &&
  ENV_API_URL.trim() !== "" &&
  ENV_API_URL.trim() !== "undefined" &&
  ENV_API_URL.trim() !== "null"
    ? ENV_API_URL.trim().replace(/\/+$/, "")
    : "https://backendcirct-6.onrender.com/api";

// Common API function
const sendAuthRequest = async (endpoint, userData) => {
  try {
    const url = `${API_URL}/auth/${endpoint}`;

    console.log("Auth API Request:", url);

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(userData)
    });

    const text = await response.text();

    let data = {};

    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          `Backend returned invalid response. Status: ${response.status}. Please check API URL.`
        );
      }
    }

    if (!response.ok) {
      throw new Error(
        data.message ||
        data.error ||
        `Request failed. Status: ${response.status}`
      );
    }

    if (!data.token || !data.user) {
      throw new Error(
        data.message || "Invalid authentication response from backend."
      );
    }

    return data;

  } catch (error) {
    console.error("Auth API Error:", error);
    throw error;
  }
};

// Signup API
export const signupUser = (userData) => {
  return sendAuthRequest("signup", userData);
};

// Login API
export const loginUser = (userData) => {
  return sendAuthRequest("login", userData);
};
