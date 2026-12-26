
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import "./App.css";

import AuthModal from "./components/AuthModal";
import ScoreUpdateListener from "./components/ScoreUpdateListener";
import LiveBallFeed from "./components/LiveBallFeed";
import FanChat from "./components/FanChat";
import Leaderboard from "./components/Leaderboard";
import PredictionPanel from "./components/PredictionPanel";

import { getMatches } from "./services/cricketService";
import { socket } from "./services/socket";

// Production Backend API URL
const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://backendcirct-6.onrender.com/api"
).replace(/\/+$/, "");

const MATCH_REFRESH_INTERVAL = 120000;
const MAX_QUESTION_LENGTH = 500;

function App() {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [filter, setFilter] = useState("all");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [showAuth, setShowAuth] = useState(false);

  // Logged-in user
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  });

  // AI states
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const aiRequestLock = useRef(false);

  const [aiMessages, setAiMessages] = useState([
    {
      sender: "ai",
      text: "Hello! I'm Krikbuzz AI. Ask me anything about cricket or the selected match."
    }
  ]);

  // Fetch matches
  const fetchMatches = useCallback(async (manual = false) => {
    try {
      if (manual) setRefreshing(true);

      const data = await getMatches();
      const matchList = Array.isArray(data) ? data : [];

      setMatches(matchList);
      setError("");

      setSelectedMatchId((currentId) => {
        const currentMatchExists = matchList.some(
          (match) => String(match.matchId) === String(currentId)
        );

        if (currentMatchExists) return currentId;

        const demoMatch = matchList.find(
          (match) => String(match.matchId) === "demo"
        );

        if (demoMatch) return "demo";

        const firstLive = matchList.find(
          (match) => match.status === "live"
        );

        return firstLive?.matchId || matchList[0]?.matchId || "";
      });
    } catch (err) {
      console.error("Fetch Matches Error:", err);
      setError("Unable to load matches. Please check your backend server.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Socket.IO connection
  useEffect(() => {
    const handleConnect = () => {
      console.log("Socket Connected:", socket.id);
    };

    const handleDisconnect = () => {
      console.log("Socket Disconnected");
    };

    const handleConnectError = (err) => {
      console.log("Socket Error:", err.message);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);

    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.disconnect();
    };
  }, []);

  // Initial fetch + automatic refresh every 120 seconds
  useEffect(() => {
    fetchMatches();

    const interval = setInterval(() => {
      fetchMatches();
    }, MATCH_REFRESH_INTERVAL);

    return () => clearInterval(interval);
  }, [fetchMatches]);

  // Filter matches
  const filteredMatches = useMemo(() => {
    if (filter === "all") return matches;

    return matches.filter((match) => match.status === filter);
  }, [matches, filter]);

  // Selected match
  const selectedMatch = matches.find(
    (match) => String(match.matchId) === String(selectedMatchId)
  );

  // Match counts
  const liveCount = matches.filter(
    (match) => match.status === "live"
  ).length;

  const upcomingCount = matches.filter(
    (match) => match.status === "upcoming"
  ).length;

  const completedCount = matches.filter(
    (match) => match.status === "completed"
  ).length;

  // Team name
  const getTeamName = (match, index) => {
    return index === 0
      ? match.team1?.shortName || match.team1?.name || "Team 1"
      : match.team2?.shortName || match.team2?.name || "Team 2";
  };

  // Team score
  const getScore = (match, index) => {
    const innings = match.inningsScores?.[index];

    if (innings) {
      return `${innings.runs ?? 0}/${innings.wickets ?? 0}`;
    }

    if (index === 0 && match.score) {
      return `${match.score.runs ?? 0}/${match.score.wickets ?? 0}`;
    }

    return "Yet to bat";
  };

  // Overs
  const getOvers = (match, index) => {
    const innings = match.inningsScores?.[index];

    if (innings?.overs !== undefined) {
      return innings.overs;
    }

    if (index === 0 && match.score?.legalBalls !== undefined) {
      const balls = match.score.legalBalls;
      return `${Math.floor(balls / 6)}.${balls % 6}`;
    }

    return "";
  };

  // Match status
  const getStatusLabel = (status) => {
    if (status === "live") return "LIVE";
    if (status === "upcoming") return "UPCOMING";
    return "COMPLETED";
  };

  // Login success
  const handleAuthSuccess = (userData) => {
    if (!userData) {
      console.error("Login Error: User data not received");
      return;
    }

    setUser(userData);

    localStorage.setItem(
      "user",
      JSON.stringify(userData)
    );

    setShowAuth(false);

    console.log("Login Successful:", userData.name);
  };

  // Logout
  const handleLogout = () => {
    localStorage.removeItem("user");
    localStorage.removeItem("token");

    setUser(null);

    console.log("User logged out");
  };

  // Ask AI backend - Login not required
  const askKrikbuzzAI = async (question) => {
    const response = await fetch(`${API_URL}/ai/ask`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        question,
        matchContext: selectedMatch
          ? {
              title: selectedMatch.title,
              status: selectedMatch.status,
              matchType: selectedMatch.matchType,
              venue: selectedMatch.venue,
              date: selectedMatch.date,
              team1: selectedMatch.team1,
              team2: selectedMatch.team2,
              inningsScores: selectedMatch.inningsScores,
              score: selectedMatch.score,
              result: selectedMatch.result
            }
          : null
      })
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "AI response failed");
    }

    return data.answer;
  };

  // AI form submit
  const handleAskAI = async (e) => {
    e.preventDefault();

    const question = aiQuestion.trim();

    if (!question || aiRequestLock.current) return;

    if (question.length > MAX_QUESTION_LENGTH) {
      setAiError("Question must be under 500 characters.");
      return;
    }

    // Prevent duplicate requests
    aiRequestLock.current = true;

    setAiMessages((previous) => [
      ...previous,
      { sender: "user", text: question }
    ]);

    setAiQuestion("");
    setAiLoading(true);
    setAiError("");

    try {
      const answer = await askKrikbuzzAI(question);

      setAiMessages((previous) => [
        ...previous,
        {
          sender: "ai",
          text: answer || "Sorry, I could not generate an answer."
        }
      ]);
    } catch (error) {
      console.error("AI Frontend Error:", error);
      setAiError(error.message);

      setAiMessages((previous) => [
        ...previous,
        {
          sender: "ai",
          text: "Sorry! AI response nahi mil paya. Please try again."
        }
      ]);
    } finally {
      aiRequestLock.current = false;
      setAiLoading(false);
    }
  };

  return (
    <div className="app">
      <ScoreUpdateListener setMatches={setMatches} />

      {/* NAVBAR */}
      <header className="navbar">
        <a className="brand" href="#home">
          <span className="brand-icon">🏏</span>
          <div>
            <h1>Krikbuzz <span>Live</span></h1>
            <p>Live Cricket Centre</p>
          </div>
        </a>

        <nav className="nav-links">
          <a className="active" href="#live">Live</a>
          <a href="#matches">Matches</a>
          <a href="#ai-assistant">AI Assistant</a>
          <a href="#community">Community</a>
        </nav>

        <div className="nav-user">
          {user ? (
            <>
              <span className="welcome-user">
                Hi, {user.name || "Fan"}
              </span>

              <button className="login-btn" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <button
              className="login-btn"
              onClick={() => setShowAuth(true)}
            >
              Login / Signup
            </button>
          )}
        </div>
      </header>

      <main className="dashboard" id="home">

        {/* WELCOME */}
        <section className="welcome-row">
          <div>
            <p className="eyebrow">WELCOME TO KRIKBUZZ LIVE</p>
            <h2>
              Every Ball. Every Moment. <span>Live.</span>
            </h2>
            <p className="welcome-description">
              Your complete cricket destination.
            </p>
          </div>

          <button
            className="refresh-btn"
            onClick={() => fetchMatches(true)}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing..." : "↻ Refresh Matches"}
          </button>
        </section>

        {/* STATS */}
        <section className="stats-row">
          <div className="stat-card">
            <span className="stat-dot live-dot"></span>
            <div>
              <p>Live Matches</p>
              <h3>{liveCount}</h3>
            </div>
          </div>

          <div className="stat-card">
            <span className="stat-dot upcoming-dot"></span>
            <div>
              <p>Upcoming</p>
              <h3>{upcomingCount}</h3>
            </div>
          </div>

          <div className="stat-card">
            <span className="stat-dot completed-dot"></span>
            <div>
              <p>Completed</p>
              <h3>{completedCount}</h3>
            </div>
          </div>
        </section>

        {/* THREE COLUMN DASHBOARD */}
        <section className="main-layout" id="live">

          {/* LEFT COLUMN */}
          <aside className="left-column">
            <div className="panel matches-panel" id="matches">
              <div className="panel-heading">
                <div>
                  <span className="section-icon">🏏</span>
                  <h3>All Matches</h3>
                </div>

                <span className="live-count">{liveCount} Live</span>
              </div>

              <div className="match-filters">
                {["all", "live", "upcoming", "completed"].map((item) => (
                  <button
                    key={item}
                    className={filter === item ? "selected" : ""}
                    onClick={() => setFilter(item)}
                  >
                    {item === "all"
                      ? "All"
                      : item === "completed"
                      ? "Done"
                      : item.charAt(0).toUpperCase() + item.slice(1)}
                  </button>
                ))}
              </div>

              <div className="match-list">
                {loading ? (
                  <p className="empty-message">Loading matches...</p>
                ) : error ? (
                  <p className="error-message">{error}</p>
                ) : filteredMatches.length === 0 ? (
                  <p className="empty-message">No matches found.</p>
                ) : (
                  filteredMatches.map((match) => (
                    <button
                      className={`match-item ${
                        String(selectedMatchId) === String(match.matchId)
                          ? "match-active"
                          : ""
                      }`}
                      key={match.matchId}
                      onClick={() => setSelectedMatchId(match.matchId)}
                    >
                      <div className="match-item-top">
                        <span className={`status-label ${match.status}`}>
                          {getStatusLabel(match.status)}
                        </span>

                        <small>{match.matchType || "Cricket"}</small>
                      </div>

                      <div className="match-teams">
                        <div>
                          <strong>{getTeamName(match, 0)}</strong>
                          <b>{getScore(match, 0)}</b>
                        </div>

                        <div>
                          <strong>{getTeamName(match, 1)}</strong>
                          <b>{getScore(match, 1)}</b>
                        </div>
                      </div>

                      <p className="match-result">
                        {match.status === "completed"
                          ? match.result || "Match completed"
                          : match.status === "upcoming"
                          ? match.date || "Match upcoming"
                          : "Match in progress"}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>

            <FanChat
              matchId={selectedMatchId}
              user={user}
              onLoginClick={() => setShowAuth(true)}
            />
          </aside>

          {/* CENTER COLUMN */}
          <section className="center-column">
            <div className="panel score-panel">
              <div className="panel-heading">
                <div>
                  <span className="section-icon">🏆</span>
                  <h3>Match Centre</h3>
                </div>

                {selectedMatch && (
                  <span className={`status-label ${selectedMatch.status}`}>
                    {getStatusLabel(selectedMatch.status)}
                  </span>
                )}
              </div>

              {!selectedMatch ? (
                <div className="score-empty">
                  {loading
                    ? "Loading match details..."
                    : "Select a match to view its score."}
                </div>
              ) : (
                <>
                  <p className="match-title">{selectedMatch.title}</p>

                  <div className="scoreboard">
                    <div className="score-team">
                      <span className="team-flag">🏏</span>
                      <h2>{getTeamName(selectedMatch, 0)}</h2>
                      <strong>{getScore(selectedMatch, 0)}</strong>

                      <small>
                        {getOvers(selectedMatch, 0)
                          ? `${getOvers(selectedMatch, 0)} overs`
                          : "Overs unavailable"}
                      </small>
                    </div>

                    <div className="versus">VS</div>

                    <div className="score-team">
                      <span className="team-flag">🏏</span>
                      <h2>{getTeamName(selectedMatch, 1)}</h2>
                      <strong>{getScore(selectedMatch, 1)}</strong>

                      <small>
                        {getOvers(selectedMatch, 1)
                          ? `${getOvers(selectedMatch, 1)} overs`
                          : "Overs unavailable"}
                      </small>
                    </div>
                  </div>

                  <div className="match-meta">
                    <span>
                      📍 {selectedMatch.venue || "Venue not available"}
                    </span>

                    <span>
                      📅 {selectedMatch.date || "Date not available"}
                    </span>
                  </div>

                  {selectedMatch.result && (
                    <p className="result-text">{selectedMatch.result}</p>
                  )}
                </>
              )}
            </div>

            <LiveBallFeed matchId={selectedMatchId} />
          </section>

          {/* RIGHT COLUMN */}
          <aside className="right-column" id="community">

            {/* AI ASSISTANT */}
            <div className="panel ai-panel" id="ai-assistant">
              <div className="panel-heading">
                <div>
                  <span className="section-icon">🤖</span>
                  <h3>AI Assistant</h3>
                </div>

                <span className="ai-status">
                  {aiLoading ? "● Thinking..." : "● Ready"}
                </span>
              </div>

              <p className="panel-subtitle">
                Ask anything about {selectedMatch?.title || "cricket"}.
              </p>

              <div className="ai-messages">
                {aiMessages.map((message, index) => (
                  <div
                    key={index}
                    className={`ai-message ${message.sender}`}
                  >
                    <span>
                      {message.sender === "ai" ? "🤖" : "👤"}
                    </span>

                    <p>{message.text}</p>
                  </div>
                ))}

                {aiLoading && (
                  <div className="ai-message ai">
                    <span>🤖</span>
                    <p>Thinking... Please wait.</p>
                  </div>
                )}
              </div>

              {aiError && (
                <p className="error-message">AI Error: {aiError}</p>
              )}

              <div className="suggestion-list">
                <button
                  type="button"
                  onClick={() => setAiQuestion("Who is batting right now?")}
                >
                  Who is batting?
                </button>

                <button
                  type="button"
                  onClick={() => setAiQuestion("What is the current score?")}
                >
                  Current score?
                </button>

                <button
                  type="button"
                  onClick={() => setAiQuestion("Who can win this match?")}
                >
                  Match prediction
                </button>
              </div>

              <form className="chat-input" onSubmit={handleAskAI}>
                <input
                  value={aiQuestion}
                  onChange={(e) => {
                    setAiQuestion(e.target.value);
                    if (aiError) setAiError("");
                  }}
                  placeholder="Ask Krikbuzz AI..."
                  maxLength={MAX_QUESTION_LENGTH}
                  disabled={aiLoading}
                />

                <button
                  type="submit"
                  disabled={!aiQuestion.trim() || aiLoading}
                >
                  {aiLoading ? "..." : "➤"}
                </button>
              </form>
            </div>

            <Leaderboard matchId={selectedMatchId} />

            <PredictionPanel
              matchId={selectedMatchId}
              match={selectedMatch}
              user={user}
            />
          </aside>
        </section>

        {/* FOOTER */}
        <footer className="footer-banner">
          <div>
            <h2>🏆 Predict · Chat · Enjoy</h2>
            <p>Be a part of the Krikbuzz Live community!</p>
          </div>

          <strong>Cricket never stops. Neither do we!</strong>
        </footer>
      </main>

      {/* AUTH MODAL */}
      {showAuth && (
        <AuthModal
          onClose={() => setShowAuth(false)}
          onSuccess={handleAuthSuccess}
        />
      )}
    </div>
  );
}

export default App;
