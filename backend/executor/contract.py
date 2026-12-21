"""Executor contracts shared with node-backend (stdlib only).

Frozen after backend round 1. Values mirror backend/node-backend/lib/types.js.
"""

ERROR_STATUS = {
    "INVALID_REQUEST": 400,
    "UNAUTHORIZED": 401,
    "CODE_DISABLED": 403,
    "BACKEND_UNAVAILABLE": 409,
    "INVALID_QASM": 422,
    "TOO_MANY_QUBITS": 422,
    "DEVICE_NOT_ALLOWED": 422,
    "BUSY": 429,
    "QUOTA_EXCEEDED": 429,
    "BACKEND_ERROR": 502,
    "NOT_CONFIGURED": 503,
    "TIMEOUT": 504,
}

FRAMEWORKS = ("qiskit", "pennylane", "cirq")
BACKEND_IDS = ("aer", "pennylane", "cirq", "qbraid")
ENTRIES = ("build", "values")
MAX_VALUES = 16

CORE_BASIS = (
    "h", "x", "y", "z", "s", "sdg", "t", "tdg",
    "rx", "ry", "rz", "p", "cx", "cz", "swap",
)

LIMITS = {
    "maxCodeBytes": 100000,
    "maxQasmBytes": 200000,
    "maxShots": 8192,
    "defaultShots": 1024,
    "maxNotebookCells": 50,
    "maxCases": 10,
    "maxQubits": 10,
    "maxOracleOps": 200,
}


class ExecError(Exception):
    """Executor error carrying a contract code and HTTP status."""

    def __init__(self, code, message, status=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status if status is not None else ERROR_STATUS.get(code, 500)

    def to_body(self):
        return {"error": self.message, "code": self.code}
