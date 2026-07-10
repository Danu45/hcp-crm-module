"""
A tiny in-memory stand-in for the hcp_master table described in the design doc.
In production this would be a real Postgres/MySQL lookup (fuzzy + territory-scoped).
Includes two "Dr. Teja"s on purpose so you can see the agent ask a clarifying
question when a name is genuinely ambiguous.
"""
import re

HCP_DB = [
    {"id": 1, "name": "Dr. Teja Rao", "clinic": "Manipal Hospital", "territory": "Bengaluru"},
    {"id": 2, "name": "Dr. Teja Nair", "clinic": "Apollo Clinic", "territory": "Bengaluru"},
    {"id": 3, "name": "Dr. Smith Anderson", "clinic": "City Care Hospital", "territory": "Mumbai"},
    {"id": 4, "name": "Dr. Priya Menon", "clinic": "Fortis Hospital", "territory": "Bengaluru"},
]


def find_hcp_candidates(message: str):
    """Very small heuristic: look for 'Dr. <FirstName>' and see how many
    HCPs in the mock DB share that first name. Returns >1 match only when
    genuinely ambiguous, so the agent can ask before guessing."""
    match = re.search(r"Dr\.?\s+([A-Z][a-zA-Z]+)", message)
    if not match:
        return []

    first_name = match.group(1).lower()
    candidates = [
        h for h in HCP_DB
        if len(h["name"].split()) > 1 and h["name"].split()[1].lower() == first_name
    ]
    return candidates
