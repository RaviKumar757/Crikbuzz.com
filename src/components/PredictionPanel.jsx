
import { useEffect, useState } from "react";
import { submitPrediction } from "../services/cricketService";
import "./PredictionPanel.css";

function PredictionPanel({ matchId, match, user }) {
    const [bucket, setBucket] = useState("");
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(false);

    const innings = match?.currentInnings || 1;
    const legalBalls = match?.score?.legalBalls || 0;
    const currentOver = Math.floor(legalBalls / 6);

    const isLive = match?.status === "live";
    const isOverStart = legalBalls % 6 === 0;

    useEffect(() => {
        setBucket("");
        setSubmitted(false);
        setMessage("");
        setError("");
    }, [matchId, innings, currentOver]);

    const handleSubmit = async () => {
        setError("");
        setMessage("");

        if (!user || !localStorage.getItem("token")) {
            setError("Please login to submit your prediction.");
            return;
        }

        if (!bucket) {
            setError("Please select a run prediction.");
            return;
        }

        if (!isLive || !isOverStart || submitted) {
            setError("Prediction is not available right now.");
            return;
        }

        try {
            setLoading(true);

            await submitPrediction(matchId, {
                innings,
                over: currentOver,
                bucket
            });

            setSubmitted(true);
            setMessage("Prediction submitted successfully!");
        } catch (err) {
            setError(err.message);

            if (
                err.message.toLowerCase().includes("already submitted")
            ) {
                setSubmitted(true);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="prediction-panel">

            <div className="prediction-header">
                <div>
                    <h2>🎯 Match Prediction</h2>
                    <p>Predict runs in the current over</p>
                </div>

                <span className="prediction-points">
                    +10 PTS
                </span>
            </div>

            <div className="prediction-info">
                <span>Innings {innings}</span>
                <span>Over {currentOver + 1}</span>
            </div>

            <p className="prediction-question">
                How many runs will be scored in this over?
            </p>

            <div className="prediction-options">
                {["0-5", "6-10", "11+"].map((option) => (
                    <button
                        key={option}
                        type="button"
                        className={
                            bucket === option
                                ? "prediction-option selected"
                                : "prediction-option"
                        }
                        onClick={() => setBucket(option)}
                        disabled={
                            !isLive ||
                            !isOverStart ||
                            submitted ||
                            loading
                        }
                    >
                        {option}
                    </button>
                ))}
            </div>

            {!isLive && (
                <p className="prediction-message">
                    Predictions are available during live matches.
                </p>
            )}

            {isLive && !isOverStart && (
                <p className="prediction-message">
                    Wait for the next over to submit a prediction.
                </p>
            )}

            {submitted && (
                <p className="prediction-success">
                    Prediction locked for this over!
                </p>
            )}

            {message && (
                <p className="prediction-success">{message}</p>
            )}

            {error && (
                <p className="prediction-error">{error}</p>
            )}

            <button
                className="prediction-submit"
                onClick={handleSubmit}
                disabled={
                    loading ||
                    submitted ||
                    !isLive ||
                    !isOverStart ||
                    !bucket
                }
            >
                {loading
                    ? "Submitting..."
                    : submitted
                    ? "Prediction Submitted"
                    : "Submit Prediction"}
            </button>

            <p className="prediction-note">
                Correct prediction earns 10 points.
            </p>

        </div>
    );
}

export default PredictionPanel;
