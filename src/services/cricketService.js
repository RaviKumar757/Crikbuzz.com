
const API_URL = "http://localhost:5000/api";

// Get all matches
export const getMatches = async () => {
    try {
        const response = await fetch(`${API_URL}/matches`);

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Failed to fetch matches");
        }

        return data.matches || [];

    } catch (error) {
        console.log("Match API Error:", error.message);
        throw error;
    }
};

// Submit prediction
export const submitPrediction = async (matchId, prediction) => {
    const token = localStorage.getItem("token");

    if (!token) {
        throw new Error("Please login to submit prediction");
    }

    const response = await fetch(
        `${API_URL}/matches/${encodeURIComponent(matchId)}/predictions`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(prediction)
        }
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(data.message || "Prediction failed");
    }

    return data;
};

// Get leaderboard
export const getLeaderboard = async (matchId) => {
    const response = await fetch(
        `${API_URL}/matches/${encodeURIComponent(matchId)}/leaderboard`
    );

    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to fetch leaderboard");
    }

    return data.leaderboard || [];
};
