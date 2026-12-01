# Póster Expo Ingenierías — contenido

> Todas las cifras son de la sesión real S01 (25 nov 2026) y coinciden con el informe y su anexo de procedencia.
> Las figuras salen de `data/S01_20261125_133815/processed/` (NO de `data/SIM_*`, que es simulado).

## Título (propuesta)

**Sistema de EMG de dos canales y termografía para estudiar la activación del muslo en la sentadilla**

Alternativa corta: *EMG + termografía: ¿qué pasa en el muslo durante una sentadilla?*

## Introducción

La electromiografía de superficie (sEMG) mide la actividad eléctrica de los músculos y permite saber cuándo y cuánto se activan. La termografía infrarroja mide la temperatura de la piel sin contacto y se ha propuesto como indicador indirecto del trabajo muscular. Combinarlas con equipo de bajo costo permitiría evaluar el ejercicio fuera de un laboratorio especializado.

En este proyecto diseñamos un sistema propio de EMG de dos canales (PCB + ESP32 con transmisión inalámbrica) y lo usamos junto con una cámara térmica para registrar el vasto lateral (VL) y el bíceps femoral (BF) durante sentadillas con peso corporal.

## Objetivo general

Diseñar y validar un sistema de adquisición de EMG de dos canales que, junto con termografía infrarroja, permita identificar la activación del vasto lateral y del bíceps femoral en cada fase de la sentadilla y relacionarla con la temperatura de la piel.

## Metodología

- **Hardware:** circuito propio de 2 canales en PCB (instrumentación, filtrado y DRL), alimentado con baterías; ESP32 a 2000 Hz por canal, envío por Wi-Fi.
- **Participante:** 1 voluntaria (20 años), pierna derecha; electrodos Ag/AgCl según SENIAM.
- **Protocolo:** reposo 15 s → CVM → 3 series × 20 sentadillas → enfriamiento.
- **Termografía:** cámara FOTRIC TK6 (ε = 0.98, 1.43 m), 7 capturas (T1–T7) con ROI en VL, rodilla y muslo control.
- **Procesamiento (Python):** filtro 20–300 Hz → corrección de fuga entre canales → rectificación → RMS 500 ms → segmentación de repeticiones → RMS y frecuencia mediana por fase y serie.

*(Aquí va un diagrama de bloques: electrodos → PCB → ESP32 → Wi-Fi → PC → análisis.)*

## Resultados

**Figura sugerida 1:** `emg/figuras/01_registro_completo.png` (registro completo con etapas).
**Figura sugerida 2:** `emg/figuras/04_rms_por_fase.png` o `06_patron_activacion_repeticion.png`.
**Figura sugerida 3:** `thermal/figuras/02_delta_t.png`.

- Registro de 295.5 s en ambos canales con solo **0.11 %** de tramas perdidas.
- **59 repeticiones** detectadas, **48 válidas**.
- Durante las series, el RMS del VL fue **~8×** el de reposo y el del BF **~19×**.
- El VL alcanzó su máxima activación en el **pico de la sentadilla: 84.1 %** de la referencia, frente a 27.2 % al inicio y 54.9 % en la recuperación.
- El BF se activó menos (**0.31 vs 0.52 mV**) y al mismo tiempo que el VL, compatible con co-contracción.
- La frecuencia mediana del BF bajó entre series (46.3 / 44.4 / 43.1 Hz): **tendencia a fatiga**; la del VL no cambió (43.0 / 41.1 / 43.2 Hz).
- La piel sobre el VL **se enfrió** (−0.58 °C al final) más que el muslo control (−0.23 °C).

| Hipótesis | ¿Se cumple? |
| --- | --- |
| VL máximo en el pico de la sentadilla | ✔ |
| BF con menor activación que VL | ✔ |
| RMS regresa a reposo al final | ~ (baja 70–85 %, sin llegar al reposo) |
| MDF baja por fatiga | ✔ en BF / ✘ en VL |
| La piel sobre el VL se calienta | ✘ |

## Conclusiones

- El sistema diseñado por el equipo registró dos músculos de forma simultánea y estable, e identificó claramente la activación del VL y del BF en cada fase de la sentadilla.
- El piloto reveló mejoras concretas de hardware: **saturación y fuga entre canales** del ADC; tras ajustar la ganancia la fuga desapareció (r entre canales ≈ 0) y queda una saturación breve en pocas repeticiones.
- Con un ejercicio corto, la termografía mostró enfriamiento y no calentamiento: la temperatura de la piel no fue un buen indicador de activación en este caso.
- Siguientes pasos: CVM contra resistencia, metrónomo y ángulo de rodilla registrados, más participantes.

## Agradecimientos

A la participante voluntaria, a los profesores de BI2005B.501 y a [laboratorio/personas que prestaron equipo, p. ej. la cámara térmica].

## Referencias

1. Hermens, H. J., et al. (2000). Development of recommendations for SEMG sensors and sensor placement procedures (SENIAM). *J. Electromyogr. Kinesiol.*, 10(5), 361–374.
2. Fernández-Cuevas, I., et al. (2015). Classification of factors influencing the use of infrared thermography in humans: A review. *Infrared Phys. Technol.*, 71, 28–55.
3. [Agregar las del informe / marco teórico del equipo]
