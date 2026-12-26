
import { useEffect, useState } from "react";
import { getLeaderboard } from "../services/cricketService";
import "./Leaderboard.css";

function Leaderboard({ matchId }) {
    const [players, setPlayers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!matchId) {
            setPlayers([]);
            setLoading(false);
            return;
        }

        let isMounted = true;

        const fetchData = async () => {
            try {
                const data = await getLeaderboard(matchId);

                if (isMounted) {
                    setPlayers(data);
                    setError("");
                }
            } catch (err) {
                if (isMounted) {
                    setError(err.message);
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        setLoading(true);
        fetchData();

        const interval = setInterval(fetchData, 10000);

        return () => {
            isMounted = false;
            clearInterval(interval);
        };
    }, [matchId]);

    return (
        <div className="leaderboard-panel">

            <div className="leaderboard-header">
                <div>
                    <h2>🏆 Leaderboard</h2>
                    <p>Top match predictors</p>
                </div>

                <span className="leaderboard-live">LIVE</span>
            </div>

            {loading && (
                <p className="leaderboard-message">
                    Loading leaderboard...
                </p>
            )}

            {!loading && error && (
                <p className="leaderboard-error">{error}</p>
            )}

            {!loading && !error && players.length === 0 && (
                <p className="leaderboard-message">
                    No scored predictions yet.
                    Be the first to earn points!
                </p>
            )}

            {!loading && !error && players.length > 0 && (
                <div className="leaderboard-list">

                    {players.map((player) => (
                        <div
                            className={`leaderboard-player ${
                                player.rank <= 3
                                    ? `top-player rank-${player.rank}`
                                    : ""
                            }`}
                            key={player.userId}
                        >
                            <div className="player-rank">
                                {player.rank === 1
                                    ? "🥇"
                                    : player.rank === 2
                                    ? "🥈"
                                    : player.rank === 3
                                    ? "🥉"
                                    : `#${player.rank}`}
                            </div>

                            <div className="player-info">
                                <h4>{player.name || "Unknown Player"}</h4>

                                <p>
                                    {player.correctPredictions} correct
                                    {" / "}
                                    {player.totalPredictions} predictions
                                </p>
                            </div>

                            <div className="player-points">
                                <strong>{player.points}</strong>
                                <span>PTS</span>
                            </div>
                        </div>
                    ))}

                </div>
            )}
        </div>
    );
}

export default Leaderboard;
