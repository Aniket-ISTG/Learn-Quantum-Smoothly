"""Pydantic models for the executor internal API (node-backend -> executor)."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from contract import LIMITS

Framework = Literal["qiskit", "pennylane", "cirq"]
BackendId = Literal["aer", "pennylane", "cirq", "qbraid"]


def _max_bytes(value: str, limit: int, name: str) -> str:
    if len(value.encode("utf-8")) > limit:
        raise ValueError(f"{name} exceeds {limit} bytes")
    return value


class CaseSpec(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    params: Dict[str, Any] = Field(default_factory=dict)


class RunCodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=LIMITS["maxCodeBytes"])
    framework: Framework
    mode: Literal["script", "challenge"] = "script"
    cases: Optional[List[CaseSpec]] = Field(default=None, min_length=1, max_length=LIMITS["maxCases"])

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
    error: Optional[str] = None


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
