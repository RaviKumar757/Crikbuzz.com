
import { useEffect, useState } from "react";
import { socket } from "../services/socket";
import "./FanChat.css";

const API_URL = (
  import.meta.env.VITE_API_URL ||
  "https://backendcirct-6.onrender.com/api"
).replace(/\/+$/, "");

// Safely handle JSON and HTML responses
const getResponseData = async (response) => {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    const responseText = await response.text();

    console.error(
      "Invalid Chat API Response:",
      response.status,
      responseText.slice(0, 200)
    );

    throw new Error(
      `Chat API returned non-JSON response. HTTP ${response.status}. Check backend URL and route.`
    );
  }

  return response.json();
};

function FanChat({ matchId, user, onLoginClick }) {
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [isConnected, setIsConnected] = useState(socket.connected);

  // Socket connection status
  useEffect(() => {
    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => setIsConnected(false);

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);

    setIsConnected(socket.connected);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
    };
  }, []);

  // Fetch previous chat messages
  useEffect(() => {
    if (!matchId) {
      setMessages([]);
      setError("");
      return;
    }

    let isActive = true;

    setMessages([]);

    const fetchChatHistory = async () => {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `${API_URL}/matches/${encodeURIComponent(matchId)}/chat`,
          {
            method: "GET",
            headers: {
              Accept: "application/json"
            }
          }
        );

        const data = await getResponseData(response);

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load chat");
        }

        if (isActive) {
          setMessages((previous) => {
            const combined = [...(data.chats || []), ...previous];

            const uniqueMessages = Array.from(
              new Map(
                combined.map((item, index) => [
                  String(item._id || `${item.createdAt}-${index}`),
                  item
                ])
              ).values()
            );

            return uniqueMessages.slice(-50);
          });
        }
      } catch (err) {
        console.error("Fan Chat History Error:", err);

        if (isActive) {
          setError(err.message || "Unable to load chat messages");
        }
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    };

    fetchChatHistory();

    return () => {
      isActive = false;
    };
  }, [matchId]);

  // Join match room and receive live messages
  useEffect(() => {
    if (!matchId) return;

    const joinRoom = () => {
      socket.emit("joinMatch", String(matchId));
    };

    const handleNewMessage = (newMessage) => {
      if (String(newMessage.matchId) !== String(matchId)) return;

      setMessages((previous) => {
        const alreadyExists = previous.some(
          (item) =>
            item._id &&
            newMessage._id &&
            String(item._id) === String(newMessage._id)
        );

        if (alreadyExists) return previous;

        return [...previous, newMessage].slice(-50);
      });
    };

    socket.on("connect", joinRoom);
    socket.on("newChatMessage", handleNewMessage);

    if (socket.connected) {
      joinRoom();
    }

    return () => {
      if (socket.connected) {
        socket.emit("leaveMatch", String(matchId));
      }

      socket.off("connect", joinRoom);
      socket.off("newChatMessage", handleNewMessage);
    };
  }, [matchId]);

  // Send message to backend
  const handleSendMessage = async (e) => {
    e.preventDefault();

    const cleanMessage = message.trim();

    if (!cleanMessage || sending) return;

    if (!user) {
      onLoginClick?.();
      return;
    }

    const token = localStorage.getItem("token");

    if (!token) {
      setError("Please login again to send messages.");
      onLoginClick?.();
      return;
    }

    if (!matchId) {
      setError("Please select a match first.");
      return;
    }

    setSending(true);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/matches/${encodeURIComponent(matchId)}/chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            text: cleanMessage
          })
        }
      );

      const data = await getResponseData(response);

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Message could not be sent");
      }

      setMessage("");

      // Add response immediately if socket echo does not arrive
      const savedMessage = data.chat || data.message;

      if (
        savedMessage &&
        typeof savedMessage === "object" &&
        savedMessage._id
      ) {
        setMessages((previous) => {
          const alreadyExists = previous.some(
            (item) => String(item._id) === String(savedMessage._id)
          );

          if (alreadyExists) return previous;

          return [...previous, savedMessage].slice(-50);
        });
      }
    } catch (err) {
      console.error("Fan Chat Send Error:", err);
      setError(err.message || "Message could not be sent");
    } finally {
      setSending(false);
    }
  };

  // Format message time
  const formatTime = (date) => {
    if (!date) return "";

    return new Date(date).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  return (
    <aside className="panel fan-panel" id="community">
      <div className="panel-heading">
        <div>
          <span className="section-icon">💬</span>
          <h3>Fan Chat</h3>
        </div>

        <span className="online-status">
          ● {isConnected ? "Connected" : "Disconnected"}
        </span>
      </div>

      <p className="panel-subtitle">
        Talk cricket with other fans.
      </p>

      {!matchId ? (
        <p className="empty-message">
          Select a match to start chatting.
        </p>
      ) : (
        <>
          <div className="fan-messages">
            {loading && (
              <p className="empty-message">
                Loading messages...
              </p>
            )}

            {!loading && messages.length === 0 && (
              <p className="empty-message">
                No messages yet. Start the conversation!
              </p>
            )}

            {messages.map((item, index) => {
              const name = item.userName || "Fan";

              return (
                <div
                  className="fan-message"
                  key={item._id || `${item.createdAt}-${index}`}
                >
                  <div className="fan-avatar">
                    {name.charAt(0).toUpperCase()}
                  </div>

                  <div className="fan-message-content">
                    <div className="fan-message-top">
                      <strong>{name}</strong>
                      <small>
                        {formatTime(item.createdAt)}
                      </small>
                    </div>

                    <p>{item.text}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {error && (
            <p className="error-message" role="alert">
              {error}
            </p>
          )}

          <form
            className="chat-input fan-input"
            onSubmit={handleSendMessage}
          >
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                user
                  ? "Type a message..."
                  : "Login to join chat..."
              }
              maxLength={300}
              disabled={sending}
            />

            <button
              type="submit"
              disabled={!message.trim() || sending}
            >
              {sending ? "..." : "➤"}
            </button>
          </form>

          <p className="chat-note">
            {user
              ? "Messages are protected by AI moderation."
              : "Login required to send messages."}
          </p>
        </>
      )}
    </aside>
  );
}

export default FanChat;
