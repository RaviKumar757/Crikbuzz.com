
import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "../services/socket";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function LiveBallFeed({ matchId }) {
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState("");

  const lastSeqRef = useRef(0);

  // Recovery management
  const recoveryPromiseRef = useRef(null);
  const pendingBallsRef = useRef(new Map());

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

    lastSeqRef.current = 0;
    recoveryPromiseRef.current = null;
    pendingBallsRef.current.clear();

    // Merge balls and prevent duplicates
    const mergeBalls = (incomingBalls) => {
      if (!active || !Array.isArray(incomingBalls)) return;

      const validBalls = incomingBalls.filter(
        (ball) => Number.isSafeInteger(Number(ball.seq))
          && Number(ball.seq) > 0
      );

      if (validBalls.length === 0) return;

      // Update last received sequence
      const highestSeq = Math.max(
        ...validBalls.map((ball) => Number(ball.seq))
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

        // Sort by sequence
        const merged = Array.from(ballMap.values()).sort(
          (a, b) => Number(a.seq) - Number(b.seq)
        );

        // Keep latest 30 balls
        return merged.slice(-30);
      });
    };

    // Store incoming balls while recovery is running
    const bufferBall = (ball) => {
      if (!ball || !Number.isSafeInteger(Number(ball.seq))) {
        return;
      }

      pendingBallsRef.current.set(Number(ball.seq), {
        ...ball,
        seq: Number(ball.seq)
      });
    };

    // Fetch missed balls from MongoDB
    const recoverBalls = async () => {
      // Avoid multiple simultaneous recovery requests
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

            console.log(
              `Recovering balls for ${matchId} after sequence ${since}`
            );

            const response = await fetch(
              `${API_URL}/matches/${encodeURIComponent(matchId)}/balls?since=${since}`
            );

            const data = await response.json();

            if (!response.ok) {
              throw new Error(
                data.message || "Unable to recover missed balls"
              );
            }

            // First merge persisted history
            const historyBalls = Array.isArray(data.balls)
              ? data.balls
              : [];

            mergeBalls(historyBalls);

            if (!active) return;

            // Process buffered live balls in sequence order
            const pendingBalls = Array.from(
              pendingBallsRef.current.values()
            ).sort((a, b) => a.seq - b.seq);

            pendingBallsRef.current.clear();

            for (const ball of pendingBalls) {
              if (!active) return;

              const seq = Number(ball.seq);

              // If a sequence gap still exists, try recovery again
              if (seq > lastSeqRef.current + 1) {
                bufferBall(ball);
                break;
              }

              mergeBalls([ball]);
            }

            // If no pending balls remain, recovery is complete
            if (pendingBallsRef.current.size === 0) {
              break;
            }
          }

          // Show buffered balls even if a sequence gap
          // could not be recovered after retries
          if (active && pendingBallsRef.current.size > 0) {
            const remainingBalls = Array.from(
              pendingBallsRef.current.values()
            ).sort((a, b) => a.seq - b.seq);

            pendingBallsRef.current.clear();
            mergeBalls(remainingBalls);

            console.warn(
              "Some sequence gaps could not be recovered."
            );
          }

          if (active) {
            setError("");
          }
        } catch (err) {
          console.error("Ball Recovery Error:", err);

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

    // Join match room and recover missed history
    const handleConnect = () => {
      if (!active) return;

      console.log("Socket connected:", socket.id);

      socket.emit("joinMatch", matchId);

      console.log("Joined live ball room:", matchId);

      recoverBalls();
    };

    // Receive live ball
    const handleNewBall = (payload) => {
      if (!active || !payload?.ball) return;

      const ball = payload.ball;

      if (String(ball.matchId) !== String(matchId)) {
        return;
      }

      const seq = Number(ball.seq);

      if (!Number.isSafeInteger(seq) || seq <= 0) {
        console.warn("Invalid ball sequence:", ball);
        return;
      }

      console.log("New Ball Received:", seq);

      // During recovery, buffer incoming live balls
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

      // Ignore duplicate or old balls
      if (seq <= lastSeqRef.current) {
        return;
      }

      mergeBalls([ball]);
    };

    // Receive updated AI commentary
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
        previousBalls.map((ball) =>
          Number(ball.seq) === Number(seq)
            ? { ...ball, commentary }
            : ball
        )
      );

      console.log("AI Commentary Updated:", seq);
    };

    // Socket listeners
    socket.on("connect", handleConnect);
    socket.on("newBall", handleNewBall);
    socket.on("ballCommentary", handleBallCommentary);

    // Handle already connected socket
    if (socket.connected) {
      handleConnect();
    } else {
      setLoading(true);
    }

    return () => {
      active = false;

      socket.off("connect", handleConnect);
      socket.off("newBall", handleNewBall);
      socket.off("ballCommentary", handleBallCommentary);

      pendingBallsRef.current.clear();

      if (socket.connected) {
        socket.emit("leaveMatch", matchId);
      }
    };
  }, [matchId]);

  const formatOvers = (ball) => {
    return `${ball.over}.${ball.ball}`;
  };

  const getBallLabel = (ball) => {
    if (ball.isWicket) return "W";
    if (ball.totalRuns === 4) return "4";
    if (ball.totalRuns === 6) return "6";

    return String(ball.totalRuns ?? 0);
  };

  if (!matchId) {
    return null;
  }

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
          <div className="live-ball-item" key={ball.seq}>
            <div className="live-ball-over">
              {formatOvers(ball)}
            </div>

            <div
              className={`live-ball-result ${
                ball.isWicket
                  ? "wicket"
                  : ball.totalRuns === 4 || ball.totalRuns === 6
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
