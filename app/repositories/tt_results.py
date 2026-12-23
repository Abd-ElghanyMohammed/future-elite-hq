"""Table tennis results: the shared winners board.

Written by the socket handler that ends a match, read by the board by the
court. Additive: nothing else reads or writes this table.
"""

from __future__ import annotations


def add(cur, winner_name: str, score: str | None = None) -> None:
    cur.execute(
        "INSERT INTO tt_results (winner_name, score) VALUES (%s, %s)",
        (winner_name, score or None),
    )


def recent(cur, limit: int = 5) -> list[dict]:
    cur.execute(
        """
        SELECT winner_name, score, played_at
        FROM tt_results
        ORDER BY played_at DESC
        LIMIT %s
        """,
        (limit,),
    )
    rows = cur.fetchall()
    return [
        {
            "winner_name": row["winner_name"],
            "score": row["score"],
            "played_at": row["played_at"].isoformat() if row["played_at"] else None,
        }
        for row in rows
    ]
