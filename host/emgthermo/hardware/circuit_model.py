"""Modelo del circuito: cuentas del ADC ↔ µV referidos a la entrada de los electrodos.

    µV = (suma / os − offset) · v_per_count / gain_total · 1e6

`v_per_count` y `gain_total` vienen de config/devices.yaml (Fase 1). Mientras sean null se usan
los valores nominales (full_scale_v / max_count_raw y gain_nominal) y `measured` es False:
los µV absolutos son aproximados, pero los porcentajes normalizados no cambian.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import yaml


@dataclass
class CircuitModel:
    v_per_count: float     # V por cuenta de una conversión (12 bits)
    gain_total: float
    os_factor: int = 8
    measured: bool = False

    @classmethod
    def from_devices(cls, devices: dict | str | Path, os_factor: int | None = None) -> "CircuitModel":
        if not isinstance(devices, dict):
            devices = yaml.safe_load(Path(devices).read_text())
        adc, analog = devices.get("adc", {}), devices.get("analog", {})
        vpc, gain = adc.get("v_per_count"), analog.get("gain_total")
        measured = vpc is not None and gain is not None
        vpc = vpc or adc.get("full_scale_v", 3.1) / adc.get("max_count_raw", 4095)
        gain = gain or analog.get("gain_nominal", 100)
        os_f = os_factor or devices.get("acquisition", {}).get("os_factor", 8)
        return cls(float(vpc), float(gain), int(os_f), measured)

    @property
    def uv_per_count(self) -> float:
        return self.v_per_count / self.gain_total * 1e6

    def counts(self, sums) -> np.ndarray:
        """Sumas del nodo → cuentas de una conversión."""
        return np.asarray(sums, dtype=np.float64) / self.os_factor

    def to_uv(self, sums, offset_counts: float | None = None) -> np.ndarray:
        """Sumas → µV en la entrada. Sin offset dado se resta la mediana (el offset de ~1.65 V)."""
        c = self.counts(sums)
        off = np.median(c) if offset_counts is None else offset_counts
        return (c - off) * self.uv_per_count

    def frequency_response(self, f_hz, highpass_hz: float = 5.0, lowpass_hz: float = 312.0,
                           notch_hz: float | None = 60.0, notch_q: float = 1.0) -> np.ndarray:
        """Ganancia aproximada (|H|) de la cadena: Butterworth de 2.º orden + notch. Para comparar con el barrido."""
        s = 2j * np.pi * np.asarray(f_hz, dtype=np.float64)
        wh, wl = 2 * np.pi * highpass_hz, 2 * np.pi * lowpass_hz
        hp = s ** 2 / (s ** 2 + np.sqrt(2) * wh * s + wh ** 2)
        lp = wl ** 2 / (s ** 2 + np.sqrt(2) * wl * s + wl ** 2)
        h = self.gain_total * hp * lp
        if notch_hz:
            wn = 2 * np.pi * notch_hz
            h = h * (s ** 2 + wn ** 2) / (s ** 2 + wn / notch_q * s + wn ** 2)
        return np.abs(h)
