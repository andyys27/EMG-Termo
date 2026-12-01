# Anexo de procedencia de las cifras

Cada cifra citada en el informe se recalculó desde los resultados de `processed/` de la sesión S01_20261125_133815 (o desde los datos crudos cuando se indica `emg_raw.csv`). Las rutas son relativas a `data/S01_20261125_133815/processed/`.

- Resultados generados el 2026-11-30T20:17:29-06:00 con el commit `9df642c` (cambios sin commit: sí), protocolo `BI2005-EMG-E4-v2.0-2026-11-27`.
- Para regenerarlos: `python analysis/make_report.py --clean`; para verificar este anexo: `python analysis/check_provenance.py`.
- Cifras verificadas: 87; con diferencias: 0.

## Resultados

| Cifra | Informe | Recalculado | Estado | Fuente | Cálculo |
| --- | --- | --- | --- | --- | --- |
| Duración del registro EMG (s) | 295.5 | 295.5 | ✓ | `qc/qc_report.json` | duration_s |
| Tramas perdidas (%) | 0.11 | 0.11 | ✓ | `qc/qc_report.json` | checks.packet_loss_pct |
| Hueco más largo (ms) | 130 | 130 | ✓ | `qc/qc_report.json` | checks.max_gap_ms |
| Mínimo ch1 en la serie 1 (cuentas) | 8963 | 8963 | ✓ | `emg_raw.csv` | mín. de ch1 en SERIE_1 |
| Máximo ch1 en la serie 1 (cuentas) | 23023 | 23023 | ✓ | `emg_raw.csv` | máx. de ch1 en SERIE_1 |
| r entre canales en reposo, sin corregir | -0.14 | -0.14 | ✓ | `emg_raw.csv` | corr. filtrada 20–300 Hz en REST |
| r entre canales en las series, sin corregir | -0.00 | -0.00 | ✓ | `emg_raw.csv` | media de las 3 series |
| k mediana de la fuga | 0.00 | 0.00 | ✓ | `emg/pipeline.json` | crosstalk.ch2_from_ch1.k_median |
| k percentil 95 | 0.29 | 0.29 | ✓ | `emg/pipeline.json` | crosstalk.ch2_from_ch1.k_p95 |
| Varianza de ch2 eliminada (%) | 0.9 | 0.9 | ✓ | `emg/pipeline.json` | crosstalk.ch2_from_ch1.var_removed_pct |
| r corregida mínima | -0.18 | -0.18 | ✓ | `emg/tablas/correlacion_canales.csv` | mín. de r |
| r corregida máxima | -0.01 | -0.01 | ✓ | `emg/tablas/correlacion_canales.csv` | máx. de r |
| Repeticiones detectadas | 59 | 59 | ✓ | `emg/tablas/reps.csv` | filas |
| Repeticiones válidas | 48 | 48 | ✓ | `emg/tablas/reps.csv` | valid = True |
| Repeticiones en la serie 3 | 20 | 20 | ✓ | `emg/tablas/reps.csv` | series = 3 |
| Excluidas por duración | 2 | 2 | ✓ | `emg/tablas/reps.csv` | exclusion = duracion |
| Excluidas por saturación | 7 | 7 | ✓ | `emg/tablas/reps.csv` | exclusion = saturacion |
| Excluidas por hueco | 2 | 2 | ✓ | `emg/tablas/reps.csv` | exclusion = hueco |
| Duración mediana de la repetición (s) | 2.02 | 2.02 | ✓ | `emg/tablas/reps.csv` | mediana de duration_s |
| Referencia VL (mV) | 0.913 | 0.913 | ✓ | `emg/reference.json` | VL.value_mv |
| Referencia BF (mV) | 0.607 | 0.607 | ✓ | `emg/reference.json` | BF.value_mv |
| RMS de la CVM, VL (mV, mejor ventana) | 0.556 | 0.556 | ✓ | `emg/reference.json` | VL.all_mv.mvc |
| RMS reposo VL (mV) | — | 0.066 |  | `emg/tablas/summary_stages.csv` | REST, VL, rms_mean_mv |
| RMS reposo BF (mV) | — | 0.016 |  | `emg/tablas/summary_stages.csv` | REST, BF, rms_mean_mv |
| RMS CVM VL (mV) | — | 0.356 |  | `emg/tablas/summary_stages.csv` | MVC, VL, rms_mean_mv |
| RMS CVM BF (mV) | — | 0.079 |  | `emg/tablas/summary_stages.csv` | MVC, BF, rms_mean_mv |
| RMS enfriamiento VL (mV) | — | 0.154 |  | `emg/tablas/summary_stages.csv` | RECOVERY, VL, rms_mean_mv |
| RMS enfriamiento BF (mV) | — | 0.043 |  | `emg/tablas/summary_stages.csv` | RECOVERY, BF, rms_mean_mv |
| RMS medio en las series, VL (mV) | 0.52 | 0.52 | ✓ | `emg/tablas/summary_stages.csv` | media de SERIE_1–3 |
| RMS medio en las series, BF (mV) | 0.31 | 0.31 | ✓ | `emg/tablas/summary_stages.csv` | media de SERIE_1–3 |
| VL pico / inicio | 3.1 | 3.1 | ✓ | `emg/tablas/features_phase.csv` | cociente de medias |
| VL pico / recuperación | 1.5 | 1.5 | ✓ | `emg/tablas/features_phase.csv` | cociente de medias |
| VL pico / reposo | 12 | 12 | ✓ | `features_phase + summary_stages` | pico (%) / REST (%) |
| Latencias medibles (casos válidos) | 23 | 23 | ✓ | `emg/tablas/onsets.csv` | onset_status = ok, valid |
| Casos válidos (rep. × músculo) | 96 | 96 | ✓ | `emg/tablas/onsets.csv` | valid = True |
| Umbral de inicio VL (mV) | 0.168 | 0.168 | ✓ | `emg/tablas/onsets.csv` | threshold_mv, VL |
| Umbral de inicio BF (mV) | 0.023 | 0.023 | ✓ | `emg/tablas/onsets.csv` | threshold_mv, BF |
| Diferencia máxima T1–T2 entre ROI (°C) | 0.07 | 0.07 | ✓ | `thermal/tablas/roi_stats.csv` | máx. |T2 − T1| de las medias |
| Corrimiento horizontal máximo (px) | 18 | 18 | ✓ | `thermal/tablas/capturas.csv` | máx. dx_px |
| Corrimiento vertical máximo (px) | 16 | 16 | ✓ | `thermal/tablas/capturas.csv` | máx. dy_px |

## Tabla R2

| Cifra | Informe | Recalculado | Estado | Fuente | Cálculo |
| --- | --- | --- | --- | --- | --- |
| RMS VL inicio (% ref) | 27.2 | 27.2 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_pct, VL, inicio, valid |
| RMS VL pico (% ref) | 84.1 | 84.1 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_pct, VL, pico, valid |
| RMS VL recuperacion (% ref) | 54.9 | 54.9 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_pct, VL, recuperacion, valid |
| RMS BF inicio (% ref) | 25.8 | 25.8 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_pct, BF, inicio, valid |
| RMS BF pico (% ref) | 76.1 | 76.1 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_pct, BF, pico, valid |
| RMS BF recuperacion (% ref) | 53.1 | 53.1 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_pct, BF, recuperacion, valid |
| RMS VL pico (mV) | 0.767 | 0.767 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_mv |
| RMS BF pico (mV) | 0.462 | 0.462 | ✓ | `emg/tablas/features_phase.csv` | media de rms_mean_mv |

## Tabla R3

| Cifra | Informe | Recalculado | Estado | Fuente | Cálculo |
| --- | --- | --- | --- | --- | --- |
| MDF VL serie 1 (Hz) | 43.0 | 43.0 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, VL, serie 1, valid |
| MDF VL serie 2 (Hz) | 41.1 | 41.1 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, VL, serie 2, valid |
| MDF VL serie 3 (Hz) | 43.2 | 43.2 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, VL, serie 3, valid |
| MDF BF serie 1 (Hz) | 46.3 | 46.3 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, BF, serie 1, valid |
| MDF BF serie 2 (Hz) | 44.4 | 44.4 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, BF, serie 2, valid |
| MDF BF serie 3 (Hz) | 43.1 | 43.1 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, BF, serie 3, valid |
| MDF VL pico (Hz) | 35.6 | 35.6 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, VL, pico |
| MDF VL inicio (Hz) | 43.4 | 43.4 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, VL, inicio |
| MDF VL recuperación (Hz) | 48.3 | 48.3 | ✓ | `emg/tablas/features_phase.csv` | media de mdf_hz, VL, recuperacion |

## Tabla R4

| Cifra | Informe | Recalculado | Estado | Fuente | Cálculo |
| --- | --- | --- | --- | --- | --- |
| T1 VL media (°C) | 28.32 | 28.32 | ✓ | `thermal/tablas/roi_stats.csv` | T1, VL, mean |
| T1 VL ΔT (°C) | 0.00 | 0.00 | ✓ | `thermal/tablas/delta_t.csv` | T1, VL, delta_c |
| T1 control media (°C) | 27.64 | 27.64 | ✓ | `thermal/tablas/roi_stats.csv` | T1, control, mean |
| T1 control ΔT (°C) | 0.00 | 0.00 | ✓ | `thermal/tablas/delta_t.csv` | T1, control, delta_c |
| T1 rodilla media (°C) | 27.52 | 27.52 | ✓ | `thermal/tablas/roi_stats.csv` | T1, rodilla, mean |
| T1 rodilla ΔT (°C) | 0.00 | 0.00 | ✓ | `thermal/tablas/delta_t.csv` | T1, rodilla, delta_c |
| T3 VL media (°C) | 28.40 | 28.40 | ✓ | `thermal/tablas/roi_stats.csv` | T3, VL, mean |
| T3 VL ΔT (°C) | 0.08 | 0.08 | ✓ | `thermal/tablas/delta_t.csv` | T3, VL, delta_c |
| T3 control media (°C) | 27.64 | 27.64 | ✓ | `thermal/tablas/roi_stats.csv` | T3, control, mean |
| T3 control ΔT (°C) | 0.00 | 0.00 | ✓ | `thermal/tablas/delta_t.csv` | T3, control, delta_c |
| T3 rodilla media (°C) | 27.46 | 27.46 | ✓ | `thermal/tablas/roi_stats.csv` | T3, rodilla, mean |
| T3 rodilla ΔT (°C) | -0.06 | -0.06 | ✓ | `thermal/tablas/delta_t.csv` | T3, rodilla, delta_c |
| T4 VL media (°C) | 28.36 | 28.36 | ✓ | `thermal/tablas/roi_stats.csv` | T4, VL, mean |
| T4 VL ΔT (°C) | 0.04 | 0.04 | ✓ | `thermal/tablas/delta_t.csv` | T4, VL, delta_c |
| T4 control media (°C) | 27.61 | 27.61 | ✓ | `thermal/tablas/roi_stats.csv` | T4, control, mean |
| T4 control ΔT (°C) | -0.03 | -0.03 | ✓ | `thermal/tablas/delta_t.csv` | T4, control, delta_c |
| T4 rodilla media (°C) | 27.60 | 27.60 | ✓ | `thermal/tablas/roi_stats.csv` | T4, rodilla, mean |
| T4 rodilla ΔT (°C) | 0.08 | 0.08 | ✓ | `thermal/tablas/delta_t.csv` | T4, rodilla, delta_c |
| T5 VL media (°C) | 27.90 | 27.90 | ✓ | `thermal/tablas/roi_stats.csv` | T5, VL, mean |
| T5 VL ΔT (°C) | -0.42 | -0.42 | ✓ | `thermal/tablas/delta_t.csv` | T5, VL, delta_c |
| T5 control media (°C) | 27.89 | 27.89 | ✓ | `thermal/tablas/roi_stats.csv` | T5, control, mean |
| T5 control ΔT (°C) | 0.25 | 0.25 | ✓ | `thermal/tablas/delta_t.csv` | T5, control, delta_c |
| T5 rodilla media (°C) | 27.44 | 27.44 | ✓ | `thermal/tablas/roi_stats.csv` | T5, rodilla, mean |
| T5 rodilla ΔT (°C) | -0.08 | -0.08 | ✓ | `thermal/tablas/delta_t.csv` | T5, rodilla, delta_c |
| T6 VL media (°C) | 28.03 | 28.03 | ✓ | `thermal/tablas/roi_stats.csv` | T6, VL, mean |
| T6 VL ΔT (°C) | -0.29 | -0.29 | ✓ | `thermal/tablas/delta_t.csv` | T6, VL, delta_c |
| T6 control media (°C) | 27.50 | 27.50 | ✓ | `thermal/tablas/roi_stats.csv` | T6, control, mean |
| T6 control ΔT (°C) | -0.13 | -0.13 | ✓ | `thermal/tablas/delta_t.csv` | T6, control, delta_c |
| T6 rodilla media (°C) | 27.50 | 27.50 | ✓ | `thermal/tablas/roi_stats.csv` | T6, rodilla, mean |
| T6 rodilla ΔT (°C) | -0.02 | -0.02 | ✓ | `thermal/tablas/delta_t.csv` | T6, rodilla, delta_c |
| T7 VL media (°C) | 27.74 | 27.74 | ✓ | `thermal/tablas/roi_stats.csv` | T7, VL, mean |
| T7 VL ΔT (°C) | -0.58 | -0.58 | ✓ | `thermal/tablas/delta_t.csv` | T7, VL, delta_c |
| T7 control media (°C) | 27.41 | 27.41 | ✓ | `thermal/tablas/roi_stats.csv` | T7, control, mean |
| T7 control ΔT (°C) | -0.23 | -0.23 | ✓ | `thermal/tablas/delta_t.csv` | T7, control, delta_c |
| T7 rodilla media (°C) | 27.11 | 27.11 | ✓ | `thermal/tablas/roi_stats.csv` | T7, rodilla, mean |
| T7 rodilla ΔT (°C) | -0.41 | -0.41 | ✓ | `thermal/tablas/delta_t.csv` | T7, rodilla, delta_c |
