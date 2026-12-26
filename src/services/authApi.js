
const API_URL = import.meta.env.VITE_API_URL;

// Common API function
const sendAuthRequest = async (endpoint, userData) => {
  try {
    const response = await fetch(`${API_URL}/auth/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(userData)
    });

    // Read response as text first
    const text = await response.text();

    // Convert response into JSON safely
    let data = {};

    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          `Backend returned invalid response. Status: ${response.status}`
        );
      }
    }

    if (!response.ok) {
      throw new Error(
        data.message || `Request failed. Status: ${response.status}`
      );
    }

    if (!text) {
      throw new Error("Backend returned an empty response.");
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
