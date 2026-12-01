# Resultados y limitaciones (sujeto S01)

Protocolo BI2005-EMG-Equipo 4, versión 2.0. Sesión del 25 de noviembre de 2026.

## Resultados

### Calidad del registro

Se registraron 295.5 s de EMG en dos canales (vasto lateral en el canal 1 y bíceps femoral en el canal 2) a 2000 Hz por canal. Se perdió el 0.11 % de las tramas y el hueco más largo fue de 130 ms. Las amplitudes se expresan en mV referidos al electrodo, calculados con la ganancia nominal de la cadena de adquisición.

Durante las sentadillas, la señal del canal 1 se mantuvo dentro del rango del ADC (de 8963 a 23 023 cuentas, con el punto medio en unas 16 900). La correlación entre canales sin corregir fue de −0.14 en reposo y de −0.00 en las series, es decir, el canal 2 no copió al canal 1. Aun así se aplicó la corrección de fuga entre canales del ADC multiplexado (ventanas de 0.5 s): la k estimada fue casi nula (mediana 0.00, percentil 95 = 0.29) y solo eliminó el 0.9 % de la varianza del canal 2 en la banda EMG. Después de la corrección, la correlación entre canales quedó entre −0.18 y −0.01 en todas las etapas.

Se realizaron 60 repeticiones (3 series de 20). Por los picos de la envolvente del VL se detectaron 59: 19, 20 y 20 en las series 1, 2 y 3; en la serie 1 una repetición no se identificó como pico separado de la envolvente. Se excluyeron 11: 7 por saturación, 2 por duración anómala (fuera de ±30 % de la mediana) y 2 por un hueco en la transmisión. Quedaron 48 repeticiones válidas (17, 16 y 15 por serie). La duración mediana de una repetición fue de 2.02 s.

### Activación por etapa

**Tabla R1.** RMS medio por etapa (ventanas de 500 ms con 50 % de traslape).

| Etapa | VL (mV) | BF (mV) | MDF VL (Hz) | MDF BF (Hz) |
| --- | --- | --- | --- | --- |
| Reposo inicial | 0.066 | 0.016 | 58.6 | 105.5 |
| CVM | 0.356 | 0.079 | 78.1 | 105.5 |
| Descanso | 0.031 | 0.019 | 62.5 | 109.4 |
| Serie 1 | 0.478 | 0.311 | 39.1 | 39.1 |
| Descanso 2 | 0.024 | 0.031 | 58.6 | 66.4 |
| Serie 2 | 0.535 | 0.298 | 35.2 | 39.1 |
| Descanso 3 | 0.045 | 0.037 | 58.6 | 62.5 |
| Serie 3 | 0.534 | 0.329 | 35.2 | 39.1 |
| Enfriamiento | 0.154 | 0.043 | 58.6 | 62.5 |

Durante las series, el RMS del VL fue unas 8 veces el del reposo, y el del BF unas 19 veces. El RMS de la CVM (VL 0.356 mV de media; 0.556 mV en su mejor ventana) quedó por debajo del de los picos de las sentadillas, por lo que no se pudo usar como referencia de normalización (ver Limitaciones). La amplitud se normalizó a la media de los picos de RMS de las repeticiones válidas (VL 0.913 mV, BF 0.607 mV). Por eso los porcentajes indican la activación relativa de cada músculo y no son comparables entre músculos.

En el enfriamiento, el RMS bajó mucho respecto a las series pero quedó por encima del reposo inicial (VL 0.154 frente a 0.066 mV; BF 0.043 frente a 0.016 mV).

### Activación por fase de la sentadilla

**Tabla R2.** RMS medio por fase en las 48 repeticiones válidas (media ± DE, % de la referencia de cada músculo).

| Fase | VL (% ref) | VL (mV) | BF (% ref) | BF (mV) |
| --- | --- | --- | --- | --- |
| Inicio | 27.2 ± 8.8 | 0.248 | 25.8 ± 19.4 | 0.157 |
| Pico de contracción | 84.1 ± 17.5 | 0.767 | 76.1 ± 23.3 | 0.462 |
| Recuperación | 54.9 ± 16.9 | 0.502 | 53.1 ± 17.7 | 0.323 |

En el VL, la activación en el pico de contracción fue unas 3.1 veces la del inicio, 1.5 veces la de la recuperación y unas 12 veces la del reposo (7.3 %). El BF siguió el mismo patrón relativo (inicio 26 %, pico 76 %, recuperación 53 %), con una amplitud absoluta menor: en el pico, 0.462 mV frente a 0.767 mV del VL (unos 0.6 veces). Ambos músculos se activaron a la vez a lo largo de la repetición, lo que es compatible con co-contracción. El patrón promedio por repetición se muestra en la figura 06.

### Frecuencia mediana y fatiga

**Tabla R3.** MDF media por serie (repeticiones válidas, media ± DE).

| Serie | VL (Hz) | BF (Hz) |
| --- | --- | --- |
| 1 | 43.0 ± 3.0 | 46.3 ± 5.6 |
| 2 | 41.1 ± 3.8 | 44.4 ± 4.8 |
| 3 | 43.2 ± 3.2 | 43.1 ± 3.2 |

La MDF del BF bajó de forma monótona entre series (46.3 → 44.4 → 43.1 Hz, −3.2 Hz), un descenso compatible con fatiga, aunque del mismo orden que su variabilidad dentro de cada serie (DE de 3–6 Hz). La MDF del VL no mostró una tendencia (43.0, 41.1 y 43.2 Hz). Dentro de cada repetición, la MDF del VL fue más baja en el pico (35.6 Hz) que en el inicio (43.4 Hz) y en la recuperación (48.3 Hz). A diferencia del reposo (~105 Hz), la MDF del BF en las series (~44 Hz) está en el rango típico del EMG de superficie, lo que indica que el canal 2 registró actividad muscular real.

### Latencia de inicio

La latencia de inicio solo es medible si el músculo está por debajo del umbral (media + 3 DE del reposo: VL 0.168 mV, BF 0.023 mV) al empezar la ventana de búsqueda, 0.5 s antes de la repetición. Esto ocurrió en 23 de las 96 combinaciones de repetición válida y músculo. En las otras 73, la envolvente no volvió a bajar del umbral entre una repetición y la siguiente, porque a 2 s por repetición el músculo no alcanza a relajarse. Con menos de una cuarta parte de los casos, la latencia no se reporta como resultado.

### Termografía

Se tomaron 7 termogramas de la vista anterior de los muslos (T1 a T7). Las capturas se alinearon entre sí por correlación de los bordes de la imagen, porque el encuadre se desplazó hasta 18 px horizontalmente y 16 px verticalmente respecto a T1. En T5 y T7 la calidad de la alineación fue baja (r ≈ 0.3), porque la participante quedó más cerca de la cámara y la imagen cambió de escala, no solo de posición; se revisó a ojo que las ROI cayeran en el mismo lugar anatómico. Las ROI (VL, rodilla y un control en el muslo contralateral) se definieron sobre T1, excluyendo los electrodos.

**Tabla R4.** Temperatura media por ROI y cambio respecto a T1 (°C).

| Momento | VL | ΔT VL | Control | ΔT control | Rodilla | ΔT rodilla |
| --- | --- | --- | --- | --- | --- | --- |
| T1 antes del reposo | 28.32 | 0.00 | 27.64 | 0.00 | 27.52 | 0.00 |
| T2 después del reposo | 28.28 | −0.04 | 27.57 | −0.07 | 27.57 | +0.05 |
| T3 antes de la CVM | 28.40 | +0.08 | 27.64 | +0.00 | 27.46 | −0.06 |
| T4 después de la CVM | 28.36 | +0.04 | 27.61 | −0.03 | 27.60 | +0.08 |
| T5 antes de la serie 1 | 27.90 | −0.42 | 27.89 | +0.25 | 27.44 | −0.08 |
| T6 después de la serie 3 | 28.03 | −0.29 | 27.50 | −0.13 | 27.50 | −0.02 |
| T7 final del enfriamiento | 27.74 | −0.58 | 27.41 | −0.23 | 27.11 | −0.41 |

La piel sobre el VL no se calentó. Al final de la prueba estaba 0.58 °C más fría que en T1, y el muslo de control bajó menos de la mitad (−0.23 °C). Después de las series el patrón fue el mismo: −0.29 °C sobre el VL frente a −0.13 °C en el control. El enfriamiento fue, por lo tanto, mayor sobre el músculo que trabajó, aunque el muslo de control no es un control ideal (limitación 8). T1 y T2, tomadas en reposo con unos 16 s de diferencia, difirieron como máximo 0.07 °C. Todos los cambios observados están muy por debajo de la exactitud absoluta típica de este tipo de cámaras (±2 °C), así que deben leerse como tendencias.

Al comparar la temperatura con la activación EMG de la etapa que acababa de terminar, no hubo una relación entre ambas. Después de las series (RMS del VL 0.52 mV) el ΔT fue de −0.29 °C, y después del reposo (0.016 mV) fue de −0.04 °C.

### Contraste con las hipótesis

| Hipótesis | Resultado |
| --- | --- |
| El RMS del VL es mayor en el pico que en el inicio, la recuperación y el reposo | Se cumple (84.1 % frente a 27.2 %, 54.9 % y 7.3 %) |
| El BF tiene menor activación que el VL (co-contracción) | Se cumple en amplitud absoluta (0.31 frente a 0.52 mV en las series), con activación simultánea de ambos músculos |
| La MDF disminuye de una serie a otra por fatiga | Se cumple en el BF (46.3, 44.4 y 43.1 Hz); no en el VL (43.0, 41.1 y 43.2 Hz) |
| En el enfriamiento el RMS regresa a los valores de reposo | Se cumple parcialmente: baja 70–85 % respecto a las series, pero queda por encima del reposo inicial |
| La piel sobre el VL se calienta después de las sentadillas | No se cumple (−0.29 °C en T6; el control cambió −0.13 °C) |

## Limitaciones

1. **Un solo participante.** Los resultados describen a S01 y no se pueden generalizar. Las repeticiones y ventanas de un mismo registro no son independientes, por lo que no se aplicaron pruebas estadísticas inferenciales; los resultados son descriptivos.
2. **CVM no válida como referencia.** El RMS de la CVM (VL 0.556 mV en su mejor ventana de 500 ms) fue menor que la media de los picos de las sentadillas (0.913 mV), y en el BF la diferencia fue mayor (0.195 frente a 0.607 mV). Probablemente la contracción isométrica de pie no logró una activación máxima. Por eso no se pudo expresar la amplitud en %CVM, como pide el protocolo, y se normalizó a la media de los picos de las repeticiones válidas. Esa normalización sirve para comparar fases y series dentro de cada músculo, pero no entre músculos.
3. **Artefacto de movimiento.** Durante las sentadillas la señal puede incluir artefacto de movimiento de los cables, además de actividad muscular. Esto también puede contribuir a la MDF baja (≈ 36 Hz) en el pico de las sentadillas.
4. **Fases y latencia aproximadas.** Sin una señal del ángulo de la rodilla, las repeticiones se segmentaron con los picos de la envolvente del VL y las fases se definieron como tercios de cada repetición. La latencia de inicio solo fue medible en 23 de 96 casos, porque el músculo no alcanzó a relajarse entre repeticiones.
5. **Escala de amplitud nominal.** No se midió la relación voltios/cuenta del ADC ni la ganancia real de la cadena, así que los valores en mV son aproximados. Los porcentajes y las comparaciones dentro de cada músculo no dependen de esta escala.
6. **Calidad de la transmisión.** Se perdió el 0.11 % de las tramas, pero el hueco más largo fue de 130 ms, por encima del límite de 20 ms; las 2 repeticiones que contenían un hueco se excluyeron.
7. **Termografía.**
    - El encuadre se desplazó entre capturas y en T5–T7 la participante quedó más cerca de la cámara. La alineación (solo traslación) compensa el desplazamiento pero no el cambio de escala; en T5 y T7 su calidad fue baja.
    - No se tomaron capturas repetidas en reposo; la repetibilidad se estimó solo con T1 y T2.
    - La temperatura de la sala se midió una vez (23 °C); no se registraron su evolución durante la prueba, la humedad ni la temperatura reflejada.
    - Los cambios medidos (≤ 0.6 °C) están muy por debajo de la exactitud absoluta típica de este tipo de cámaras.
8. **ROI de control en la pierna lesionada.** La ROI de control está en el muslo izquierdo, que tiene una lesión de fibrosis y llevaba kinesiotape en la cara lateral del muslo y la rodilla. La lesión puede alterar la perfusión y la temperatura de la piel, y la cinta tiene una emisividad distinta a la de la piel y aísla la zona que cubre. Por eso el muslo izquierdo no es un control ideal del derecho, y la comparación entre el VL y el control debe tomarse con cautela.
