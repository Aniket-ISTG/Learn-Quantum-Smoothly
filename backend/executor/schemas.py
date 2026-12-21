"""Pydantic models for the executor internal API (node-backend -> executor)."""

from typing import Annotated, Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from contract import CORE_BASIS, LIMITS, MAX_VALUES

Framework = Literal["qiskit", "pennylane", "cirq"]
BackendId = Literal["aer", "pennylane", "cirq", "qbraid"]


def _max_bytes(value: str, limit: int, name: str) -> str:
    if len(value.encode("utf-8")) > limit:
        raise ValueError(f"{name} exceeds {limit} bytes")
    return value


Gate = Literal[CORE_BASIS]
Wire = Annotated[int, Field(ge=0, le=LIMITS["maxQubits"] - 1)]
Unit = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]


class OpSpec(BaseModel):
    gate: Gate
    wires: List[Wire] = Field(min_length=1, max_length=2)
    params: List[Unit] = Field(default_factory=list, max_length=1)


class CaseSpec(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    params: Dict[str, Any] = Field(default_factory=dict)
    visible: bool = False
    qubits: Optional[int] = Field(default=None, ge=1, le=LIMITS["maxQubits"])
    oracle: Optional[List[OpSpec]] = Field(default=None, max_length=LIMITS["maxOracleOps"])


class RunCodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=LIMITS["maxCodeBytes"])
    framework: Framework
    mode: Literal["script", "challenge"] = "script"
    cases: Optional[List[CaseSpec]] = Field(default=None, min_length=1, max_length=LIMITS["maxCases"])
    entry: Literal["build", "values"] = "build"
    function: str = Field(default="build", pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,31}$")

    @field_validator("code")
    @classmethod
    def _code_bytes(cls, v: str) -> str:
        return _max_bytes(v, LIMITS["maxCodeBytes"], "code")


class ExecErrorInfo(BaseModel):
    type: str
    message: str
    line: Optional[int] = None


class CircuitOut(BaseModel):
    caseId: str
    qasm: Optional[str] = None
    values: Optional[List[FiniteFloat]] = Field(default=None, min_length=1, max_length=MAX_VALUES)
    error: Optional[str] = None
    timedOut: bool = False


class RunCodeResponse(BaseModel):
    ok: bool
    exitCode: Optional[int] = None
    stdout: str
    stderr: str
    truncated: bool
    timedOut: bool
    durationMs: int
    error: Optional[ExecErrorInfo] = None
    circuits: List[CircuitOut] = Field(default_factory=list)
    versions: Dict[str, str] = Field(default_factory=dict)


class RunQasmRequest(BaseModel):
    qasm: str = Field(min_length=1, max_length=LIMITS["maxQasmBytes"])
    backend: BackendId
    shots: int = Field(default=LIMITS["defaultShots"], ge=1, le=LIMITS["maxShots"])
    seed: Optional[int] = None
    deviceId: Optional[str] = Field(default=None, max_length=200)

    @field_validator("qasm")
    @classmethod
    def _qasm_bytes(cls, v: str) -> str:
        return _max_bytes(v, LIMITS["maxQasmBytes"], "qasm")


class RunQasmResponse(BaseModel):
    backend: BackendId
    deviceId: Optional[str] = None
    qubits: int
    shots: int
    seed: int
    probabilities: Optional[List[float]] = None
    counts: Dict[str, int]
    countsSource: Literal["simulator", "sampled", "qbraid"]
    durationMs: int
    versions: Dict[str, str] = Field(default_factory=dict)


class DeviceInfo(BaseModel):
    id: str
    name: str


class BackendInfo(BaseModel):
    id: BackendId
    label: str
    framework: Literal["qiskit", "pennylane", "cirq", "qbraid"]
    available: bool
    reason: Optional[str] = None
    devices: List[DeviceInfo] = Field(default_factory=list)


class BackendsResponse(BaseModel):
    backends: List[BackendInfo]
