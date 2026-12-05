"""User corrections: receipt splits and Flik/P2P reimbursements."""
from core.database import CATEGORIES


def _get(conn, tx_id):
    row = conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,)).fetchone()
    if row is None:
        raise ValueError(f"transaction {tx_id} does not exist")
    return row


def _has_splits(conn, tx_id) -> bool:
    return conn.execute("SELECT 1 FROM transaction_splits WHERE parent_transaction_id = ?",
                        (tx_id,)).fetchone() is not None


def recalculate_all(conn) -> None:
    conn.execute("""
        UPDATE transactions SET effective_amount = ROUND(amount
            + COALESCE((SELECT SUM(linked_amount) FROM transaction_links
                        WHERE expense_transaction_id = transactions.id), 0)
            - COALESCE((SELECT SUM(linked_amount) FROM transaction_links
                        WHERE reimbursement_transaction_id = transactions.id), 0), 2)""")


def link_reimbursement(conn, expense_id, reimbursement_id, linked_amount) -> None:
    expense, income = _get(conn, expense_id), _get(conn, reimbursement_id)
    if linked_amount <= 0:
        raise ValueError("linked_amount must be positive")
    if expense["amount"] >= 0 or income["amount"] <= 0:
        raise ValueError("an expense must be linked to an incoming payment")
    if expense["is_internal_transfer"] or income["is_internal_transfer"]:
        raise ValueError("internal transfers cannot be linked")
    if _has_splits(conn, expense_id) or _has_splits(conn, reimbursement_id):
        raise ValueError("remove the splits first; linking changes the total they add up to")
    if round(linked_amount - abs(expense["effective_amount"]), 2) > 0:
        raise ValueError("linked_amount is larger than what is left of the expense")
    if round(linked_amount - income["effective_amount"], 2) > 0:
        raise ValueError("linked_amount is larger than what is left of the reimbursement")
    if conn.execute("SELECT 1 FROM transaction_links WHERE expense_transaction_id = ?"
                    " AND reimbursement_transaction_id = ?", (expense_id, reimbursement_id)).fetchone():
        raise ValueError("these transactions are already linked")
    with conn:
        conn.execute("INSERT INTO transaction_links (expense_transaction_id,"
                     " reimbursement_transaction_id, linked_amount) VALUES (?, ?, ?)",
                     (expense_id, reimbursement_id, linked_amount))
        recalculate_all(conn)


def unlink_reimbursement(conn, link_id) -> None:
    link = conn.execute("SELECT * FROM transaction_links WHERE id = ?", (link_id,)).fetchone()
    if link is None:
        raise ValueError(f"link {link_id} does not exist")
    if _has_splits(conn, link["expense_transaction_id"]) or _has_splits(conn, link["reimbursement_transaction_id"]):
        raise ValueError("remove the splits first; unlinking changes the total they add up to")
    with conn:
        conn.execute("DELETE FROM transaction_links WHERE id = ?", (link_id,))
        recalculate_all(conn)


def set_splits(conn, tx_id, splits) -> None:
    """Replace all splits. `splits`: [{amount, category, note?}]. An empty list removes them."""
    parent = _get(conn, tx_id)
    if splits:
        if parent["is_internal_transfer"]:
            raise ValueError("internal transfers cannot be split")
        for s in splits:
            if s["amount"] * parent["effective_amount"] <= 0:
                raise ValueError("every split must have the same sign as the transaction")
            if s["category"] not in CATEGORIES:
                raise ValueError(f"unknown category: {s['category']}")
        if abs(round(sum(s["amount"] for s in splits) - parent["effective_amount"], 2)) >= 0.01:
            raise ValueError("splits must add up to the effective amount")
    with conn:
        conn.execute("DELETE FROM transaction_splits WHERE parent_transaction_id = ?", (tx_id,))
        conn.executemany(
            "INSERT INTO transaction_splits (parent_transaction_id, amount, category, note)"
            " VALUES (?, ?, ?, ?)",
            [(tx_id, s["amount"], s["category"], s.get("note")) for s in splits])
