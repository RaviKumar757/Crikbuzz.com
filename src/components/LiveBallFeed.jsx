
import {
  useEffect,
  useRef,
  useState
} from "react";

import { socket } from "../services/socket";

// ==========================================
// 1. BACKEND API CONFIGURATION
// ==========================================

const ENV_API_URL = import.meta.env.VITE_API_URL;

const API_URL =
  ENV_API_URL &&
  ENV_API_URL.trim() !== "" &&
  ENV_API_URL.trim() !== "undefined" &&
  ENV_API_URL.trim() !== "null"
    ? ENV_API_URL.trim().replace(/\/+$/, "")
    : "https://backendcirct-6.onrender.com/api";

console.log("Live Ball Feed API URL:", API_URL);

// ==========================================
// 2. SAFE API RESPONSE
// ==========================================

const getResponseData = async (response) => {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    const responseText = await response.text();

    console.error(
      "Invalid Ball API Response:",
      response.status,
      responseText.slice(0, 200)
    );

    throw new Error(
      `Ball API returned non-JSON response. HTTP ${response.status}.`
    );
  }

  return response.json();
};

// ==========================================
// 3. LIVE BALL FEED COMPONENT
// ==========================================

function LiveBallFeed({ matchId }) {
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState("");

  const lastSeqRef = useRef(0);
  const recoveryPromiseRef = useRef(null);
  const pendingBallsRef = useRef(new Map());

  // ==========================================
  // 4. MAIN SOCKET AND RECOVERY EFFECT
  // ==========================================

  useEffect(() => {
    if (!matchId) {
      setBalls([]);
      setLoading(false);
      return;
    }

    let active = true;

    setBalls([]);
    setError("");
    setLoading(true);
    setRecovering(false);

    lastSeqRef.current = 0;
    recoveryPromiseRef.current = null;
    pendingBallsRef.current.clear();

    // ==========================================
    // 5. MERGE BALLS
    // ==========================================

    const mergeBalls = (incomingBalls) => {
      if (!active || !Array.isArray(incomingBalls)) {
        return;
      }

      const validBalls = incomingBalls
        .filter((ball) => {
          return (
            Number.isSafeInteger(Number(ball.seq)) &&
            Number(ball.seq) > 0
          );
        })
        .map((ball) => ({
          ...ball,
          seq: Number(ball.seq)
        }));

      if (validBalls.length === 0) return;

      setBalls((previousBalls) => {
        const ballMap = new Map();

        previousBalls.forEach((ball) => {
          ballMap.set(Number(ball.seq), ball);
        });

        validBalls.forEach((ball) => {
          const seq = Number(ball.seq);

          ballMap.set(seq, {
            ...ballMap.get(seq),
            ...ball,
            seq
          });
        });

        const merged = Array.from(ballMap.values()).sort(
          (a, b) => a.seq - b.seq
        );

        return merged.slice(-30);
      });

      // Update latest received sequence
      const highestSeq = Math.max(
        ...validBalls.map((ball) => ball.seq)
      );

      lastSeqRef.current = Math.max(
        lastSeqRef.current,
        highestSeq
      );
    };

    // ==========================================
    // 6. BUFFER LIVE BALLS
    // ==========================================

    const bufferBall = (ball) => {
      if (!ball) return;

      const seq = Number(ball.seq);

      if (!Number.isSafeInteger(seq) || seq <= 0) {
        return;
      }

      pendingBallsRef.current.set(seq, {
        ...ball,
        seq
      });
    };

    // ==========================================
    // 7. RECOVER MISSED BALLS
    // ==========================================

    const recoverBalls = async () => {
      if (recoveryPromiseRef.current) {
        return recoveryPromiseRef.current;
      }

      const recoveryTask = (async () => {
        setRecovering(true);

        try {
          let attempts = 0;
          const maxAttempts = 3;

          while (active && attempts < maxAttempts) {
            attempts++;

            const since = lastSeqRef.current;

            const recoveryURL =
              `${API_URL}/matches/${encodeURIComponent(matchId)}/balls?since=${since}`;

            console.log(
              `Recovering balls for ${matchId} after sequence ${since}`
            );

            console.log("Ball Recovery API:", recoveryURL);

            const response = await fetch(recoveryURL, {
              method: "GET",
              headers: {
                Accept: "application/json"
              }
            });

            const data = await getResponseData(response);

            if (!response.ok || data.success === false) {
              throw new Error(
                data.message ||
                `Unable to recover balls. HTTP ${response.status}`
              );
            }

            const historyBalls = Array.isArray(data.balls)
              ? data.balls
              : [];

            mergeBalls(historyBalls);

            if (!active) return;

            const pendingBalls = Array.from(
              pendingBallsRef.current.values()
            ).sort((a, b) => a.seq - b.seq);

            pendingBallsRef.current.clear();

            let foundGap = false;

            for (const ball of pendingBalls) {
              if (!active) return;

              const seq = Number(ball.seq);

              if (seq <= lastSeqRef.current) {
                continue;
              }

              if (seq > lastSeqRef.current + 1) {
                bufferBall(ball);
                foundGap = true;
                continue;
              }

              mergeBalls([ball]);
            }

            if (!foundGap) {
              break;
            }
          }

          if (active && pendingBallsRef.current.size > 0) {
            console.warn(
              "Some sequence gaps could not be recovered."
            );

            const remainingBalls = Array.from(
              pendingBallsRef.current.values()
            ).sort((a, b) => a.seq - b.seq);

            // Keep received live balls visible.
            // Next socket gap will trigger recovery again.
            mergeBalls(remainingBalls);

            pendingBallsRef.current.clear();
          }

          if (active) {
            setError("");
          }
        } catch (err) {
          console.error("Ball Recovery Error:", err);

          if (active) {
            setError(err.message || "Unable to recover ball history");
          }
        } finally {
          if (active) {
            setLoading(false);
            setRecovering(false);
          }

          recoveryPromiseRef.current = null;
        }
      })();

      recoveryPromiseRef.current = recoveryTask;

      return recoveryTask;
    };

    // ==========================================
    // 8. SOCKET CONNECTION
    // ==========================================

    const handleConnect = () => {
      if (!active) return;

      console.log("Socket Connected:", socket.id);

      socket.emit("joinMatch", String(matchId));

      console.log("Joined Live Ball Room:", matchId);

      recoverBalls();
    };

    // ==========================================
    // 9. RECEIVE NEW BALL
    // ==========================================

    const handleNewBall = (payload) => {
      if (!active || !payload?.ball) return;

      const ball = payload.ball;

      if (String(ball.matchId) !== String(matchId)) {
        return;
      }

      const seq = Number(ball.seq);

      if (!Number.isSafeInteger(seq) || seq <= 0) {
        console.warn("Invalid Ball Sequence:", ball);
        return;
      }

      console.log("New Ball Received:", seq);

      if (seq <= lastSeqRef.current) {
        return;
      }

      if (recoveryPromiseRef.current) {
        bufferBall(ball);
        return;
      }

      if (seq > lastSeqRef.current + 1) {
        console.warn(
          `Sequence Gap Detected! Expected: ${
            lastSeqRef.current + 1
          }, Received: ${seq}`
        );

        bufferBall(ball);
        recoverBalls();
        return;
      }

      mergeBalls([ball]);
    };

    // ==========================================
    // 10. RECEIVE AI COMMENTARY
    // ==========================================

    const handleBallCommentary = ({
      matchId: commentaryMatchId,
      seq,
      commentary
    }) => {
      if (!active) return;

      if (String(commentaryMatchId) !== String(matchId)) {
        return;
      }

      setBalls((previousBalls) =>
        previousBalls.map((ball) => {
          if (Number(ball.seq) === Number(seq)) {
            return {
              ...ball,
              commentary
            };
          }

          return ball;
        })
      );

      console.log("AI Commentary Updated:", seq);
    };

    // ==========================================
    // 11. SOCKET EVENT LISTENERS
    // ==========================================

    socket.on("connect", handleConnect);
    socket.on("newBall", handleNewBall);
    socket.on("ballCommentary", handleBallCommentary);

    if (socket.connected) {
      handleConnect();
    }

    // ==========================================
    // 12. CLEANUP
    // ==========================================

    return () => {
      active = false;

      socket.off("connect", handleConnect);
      socket.off("newBall", handleNewBall);
      socket.off("ballCommentary", handleBallCommentary);

      pendingBallsRef.current.clear();

      if (socket.connected) {
        socket.emit("leaveMatch", String(matchId));
      }
    };
  }, [matchId]);

  // ==========================================
  // 13. FORMAT OVERS
  // ==========================================

  const formatOvers = (ball) => {
    return `${ball.over}.${ball.ball}`;
  };

  // ==========================================
  // 14. BALL LABEL
  // ==========================================

  const getBallLabel = (ball) => {
    if (ball.isWicket) return "W";

    if (ball.totalRuns === 4) return "4";

    if (ball.totalRuns === 6) return "6";

    return String(ball.totalRuns ?? 0);
  };

  // ==========================================
  // 15. NO MATCH SELECTED
  // ==========================================

  if (!matchId) {
    return null;
  }

  // ==========================================
  // 16. UI
  // ==========================================

  return (
    <section className="panel live-ball-panel">
      <div className="panel-heading">
        <div>
          <span className="section-icon">🏏</span>
          <h3>Live Ball Feed</h3>
        </div>

        <span className="online-status">
          ● {socket.connected ? "Live" : "Connecting"}
        </span>
      </div>

      <p className="panel-subtitle">
        Latest ball-by-ball updates
      </p>

      {loading && balls.length === 0 && (
        <p className="empty-message">
          Loading ball history...
        </p>
      )}

      {recovering && (
        <p className="panel-subtitle">
          Recovering missed balls...
        </p>
      )}

      {error && (
        <p className="error-message">
          {error}
        </p>
      )}

      {!loading && balls.length === 0 && !error && (
        <p className="empty-message">
          No balls available yet. Waiting for the next delivery...
        </p>
      )}

      <div className="live-ball-list">
        {[...balls].reverse().map((ball) => (
          <div
            className="live-ball-item"
            key={ball.seq}
          >
            <div className="live-ball-over">
              {formatOvers(ball)}
            </div>

            <div
              className={`live-ball-result ${
                ball.isWicket
                  ? "wicket"
                  : ball.totalRuns === 4 ||
                    ball.totalRuns === 6
                  ? "boundary"
                  : ""
              }`}
            >
              {getBallLabel(ball)}
            </div>

            <div className="live-ball-details">
              <strong>
                {ball.isWicket
                  ? "Wicket!"
                  : ball.totalRuns === 4
                  ? "FOUR!"
                  : ball.totalRuns === 6
                  ? "SIX!"
                  : `${ball.totalRuns} run(s)`}
              </strong>

              <p>
                {ball.commentary || "Ball completed"}
              </p>

              <small>
                {ball.batsman || "Batsman"} ·{" "}
                {ball.bowler || "Bowler"}
              </small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default LiveBallFeed;
