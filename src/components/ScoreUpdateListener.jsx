
import { useEffect } from "react";
import { socket } from "../services/socket";

function ScoreUpdateListener({ setMatches }) {
  useEffect(() => {
    const handleScoreUpdate = ({ matchId, match }) => {
      setMatches((previousMatches) =>
        previousMatches.map((item) =>
          String(item.matchId) === String(matchId)
            ? match
            : item
        )
      );

      console.log("LIVE MATCH:", match.title);

      console.log(
        "LATEST SCORE:",
        match.inningsScores?.map((inning) => ({
          runs: inning.runs,
          wickets: inning.wickets,
          overs: inning.overs,
          inning: inning.inning
        }))
      );
    };

    socket.on("scoreUpdate", handleScoreUpdate);

    return () => {
      socket.off("scoreUpdate", handleScoreUpdate);
    };
  }, [setMatches]);

  return null;
}

export default ScoreUpdateListener;
