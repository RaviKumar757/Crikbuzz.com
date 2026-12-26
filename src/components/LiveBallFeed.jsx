
import {
  useEffect,
  useRef,
  useState
} from "react";

import { socket } from "../services/socket";

// ==========================================
// 1. BACKEND API CONFIGURATION
// ==========================================

const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://backendcirct-6.onrender.com/api"
).replace(/\/+$/, "");

// ==========================================
// 2. LIVE BALL FEED COMPONENT
// ==========================================

function LiveBallFeed({ matchId }) {

  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState("");

  const lastSeqRef = useRef(0);

  // Recovery management
  const recoveryPromiseRef = useRef(null);

  const pendingBallsRef = useRef(new Map());

  // ==========================================
  // 3. MAIN SOCKET AND RECOVERY EFFECT
  // ==========================================

  useEffect(() => {

    if (!matchId) {
      setBalls([]);
      setLoading(false);
      return;
    }

    let active = true;

    // Reset when match changes
    setBalls([]);
    setError("");
    setLoading(true);
    setRecovering(false);

    lastSeqRef.current = 0;

    recoveryPromiseRef.current = null;

    pendingBallsRef.current.clear();

    // ==========================================
    // 4. MERGE BALLS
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

      if (validBalls.length === 0) {
        return;
      }

      // Update sequence
      const highestSeq = Math.max(
        ...validBalls.map((ball) => ball.seq)
      );

      lastSeqRef.current = Math.max(
        lastSeqRef.current,
        highestSeq
      );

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

        const merged = Array.from(
          ballMap.values()
        ).sort(
          (a, b) => a.seq - b.seq
        );

        // Keep latest 30 balls
        return merged.slice(-30);

      });

    };

    // ==========================================
    // 5. BUFFER LIVE BALLS
    // ==========================================

    const bufferBall = (ball) => {

      if (
        !ball ||
        !Number.isSafeInteger(Number(ball.seq))
      ) {
        return;
      }

      const seq = Number(ball.seq);

      pendingBallsRef.current.set(seq, {
        ...ball,
        seq
      });

    };

    // ==========================================
    // 6. SAFE JSON RESPONSE
    // ==========================================

    const getResponseData = async (response) => {

      const contentType =
        response.headers.get("content-type") || "";

      if (!contentType.includes("application/json")) {

        const responseText = await response.text();

        console.error(
          "Invalid API Response:",
          response.status,
          responseText.slice(0, 200)
        );

        throw new Error(
          `API returned non-JSON response. HTTP ${response.status}. Check backend URL and route.`
        );
      }

      return response.json();

    };

    // ==========================================
    // 7. RECOVER MISSED BALLS
    // ==========================================

    const recoverBalls = async () => {

      // Prevent duplicate recovery requests
      if (recoveryPromiseRef.current) {
        return recoveryPromiseRef.current;
      }

      const recoveryTask = (async () => {

        setRecovering(true);

        try {

          let attempts = 0;

          const maxAttempts = 3;

          while (
            active &&
            attempts < maxAttempts
          ) {

            attempts++;

            const since = lastSeqRef.current;

            const recoveryURL =
              `${API_URL}/matches/${encodeURIComponent(matchId)}/balls?since=${since}`;

            console.log(
              `Recovering balls for ${matchId} after sequence ${since}`
            );

            console.log(
              "Ball Recovery API:",
              recoveryURL
            );

            const response = await fetch(
              recoveryURL,
              {
                method: "GET",
                headers: {
                  Accept: "application/json"
                }
              }
            );

            const data = await getResponseData(response);

            if (!response.ok || data.success === false) {

              throw new Error(
                data.message ||
                `Unable to recover balls. HTTP ${response.status}`
              );

            }

            // Read recovered balls
            const historyBalls = Array.isArray(data.balls)
              ? data.balls
              : [];

            // Merge persisted history
            mergeBalls(historyBalls);

            if (!active) {
              return;
            }

            // Process buffered live balls
            const pendingBalls = Array.from(
              pendingBallsRef.current.values()
            ).sort(
              (a, b) => a.seq - b.seq
            );

            pendingBallsRef.current.clear();

            for (const ball of pendingBalls) {

              if (!active) {
                return;
              }

              const seq = Number(ball.seq);

              // Ignore duplicate or old balls
              if (seq <= lastSeqRef.current) {
                continue;
              }

              // Detect remaining sequence gap
              if (seq > lastSeqRef.current + 1) {

                bufferBall(ball);

                break;
              }

              mergeBalls([ball]);

            }

            // Recovery complete
            if (pendingBallsRef.current.size === 0) {
              break;
            }

          }

          // Process remaining buffered balls
          if (
            active &&
            pendingBallsRef.current.size > 0
          ) {

            const remainingBalls = Array.from(
              pendingBallsRef.current.values()
            ).sort(
              (a, b) => a.seq - b.seq
            );

            console.warn(
              "Some sequence gaps could not be recovered."
            );

            // Preserve received balls
            mergeBalls(remainingBalls);

            pendingBallsRef.current.clear();

          }

          if (active) {
            setError("");
          }

        } catch (err) {

          console.error(
            "Ball Recovery Error:",
            err
          );

          if (active) {
            setError(err.message);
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

      if (!active) {
        return;
      }

      console.log(
        "Socket Connected:",
        socket.id
      );

      // Join match room
      socket.emit("joinMatch", String(matchId));

      console.log(
        "Joined Live Ball Room:",
        matchId
      );

      // Recover missed balls
      recoverBalls();

    };

    // ==========================================
    // 9. RECEIVE NEW BALL
    // ==========================================

    const handleNewBall = (payload) => {

      if (!active || !payload?.ball) {
        return;
      }

      const ball = payload.ball;

      if (
        String(ball.matchId) !== String(matchId)
      ) {
        return;
      }

      const seq = Number(ball.seq);

      if (
        !Number.isSafeInteger(seq) ||
        seq <= 0
      ) {

        console.warn(
          "Invalid Ball Sequence:",
          ball
        );

        return;
      }

      console.log(
        "New Ball Received:",
        seq
      );

      // Ignore duplicate balls
      if (seq <= lastSeqRef.current) {
        return;
      }

      // Buffer while recovery is running
      if (recoveryPromiseRef.current) {

        bufferBall(ball);

        return;
      }

      // Detect missing sequence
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

      // Add new ball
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

      if (!active) {
        return;
      }

      if (
        String(commentaryMatchId) !== String(matchId)
      ) {
        return;
      }

      setBalls((previousBalls) => {

        return previousBalls.map((ball) => {

          if (Number(ball.seq) === Number(seq)) {

            return {
              ...ball,
              commentary
            };

          }

          return ball;

        });

      });

      console.log(
        "AI Commentary Updated:",
        seq
      );

    };

    // ==========================================
    // 11. SOCKET EVENT LISTENERS
    // ==========================================

    socket.on("connect", handleConnect);

    socket.on("newBall", handleNewBall);

    socket.on(
      "ballCommentary",
      handleBallCommentary
    );

    // Already connected socket
    if (socket.connected) {

      handleConnect();

    } else {

      setLoading(true);

    }

    // ==========================================
    // 12. CLEANUP
    // ==========================================

    return () => {

      active = false;

      socket.off("connect", handleConnect);

      socket.off("newBall", handleNewBall);

      socket.off(
        "ballCommentary",
        handleBallCommentary
      );

      pendingBallsRef.current.clear();

      if (socket.connected) {

        socket.emit(
          "leaveMatch",
          String(matchId)
        );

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

    if (ball.isWicket) {
      return "W";
    }

    if (ball.totalRuns === 4) {
      return "4";
    }

    if (ball.totalRuns === 6) {
      return "6";
    }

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

          <span className="section-icon">
            🏏
          </span>

          <h3>
            Live Ball Feed
          </h3>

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
