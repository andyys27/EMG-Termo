# Resultados y limitaciones (sujeto S01)

Protocolo BI2005-EMG-Equipo 4, versión 2.0. Sesión del 25 de noviembre de 2026.

## Resultados

### Calidad del registro

Se registraron 295.5 s de EMG en dos canales (vasto lateral en el canal 1 y bíceps femoral en el canal 2) a 2000 Hz por canal. Se perdió el 0.11 % de las tramas y el hueco más largo fue de 130 ms. Las amplitudes se expresan en mV referidos al electrodo, calculados con la ganancia nominal de la cadena de adquisición.

Durante las sentadillas, la señal del canal 1 alcanzó casi todo el rango del ADC (de 1276 a 31360 cuentas, con el punto medio en unas 16 900). Con esas excursiones, una fracción de la señal del canal 1 apareció en el canal 2 por fuga entre canales del ADC multiplexado de la ESP32-C3. Antes de corregirla, la correlación entre canales era de 0.30 en reposo y de 0.99 en las series. Se restó al canal 2 la fuga estimada en ventanas de 0.5 s (k mediana = 0.20, percentil 95 = 0.27), lo que eliminó el 98.2 % de la varianza del canal 2 en la banda EMG. Después de la corrección, la correlación entre canales quedó entre −0.04 y 0.01 en todas las etapas.

Se realizaron 60 repeticiones (3 series de 20). Por los picos de la envolvente del VL se detectaron 58: 20, 20 y 18 en las series 1, 2 y 3; en la serie 3 dos repeticiones no se identificaron como picos separados de la envolvente. Se excluyeron 9: 7 por duración anómala (fuera de ±30 % de la mediana), 1 por saturación y 1 por un hueco en la transmisión. Quedaron 49 repeticiones válidas (19, 15 y 15 por serie). La duración mediana de una repetición fue de 1.97 s.

### Activación por etapa

**Tabla R1.** RMS medio por etapa (ventanas de 500 ms con 50 % de traslape).

| Etapa | VL (mV) | BF (mV) | MDF VL (Hz) | MDF BF (Hz) |
| --- | --- | --- | --- | --- |
| Reposo inicial | 0.016 | 0.005 | 97.7 | 101.6 |
| CVM | 0.041 | 0.009 | 89.8 | 109.4 |
| Descanso | 0.008 | 0.006 | 121.1 | 105.5 |
| Serie 1 | 0.530 | 0.023 | 39.1 | 105.5 |
| Descanso 2 | 0.045 | 0.009 | 74.2 | 89.8 |
| Serie 2 | 0.492 | 0.023 | 43.0 | 109.4 |
| Descanso 3 | 0.045 | 0.008 | 74.2 | 89.8 |
| Serie 3 | 0.534 | 0.023 | 39.1 | 113.3 |
| Enfriamiento | 0.022 | 0.007 | 78.1 | 89.8 |

Durante las series, el RMS del VL fue unas 33 veces el del reposo, y el del BF unas 4.5 veces. El RMS de la CVM (VL 0.041 mV) quedó muy por debajo del de las sentadillas, por lo que no se pudo usar como referencia de normalización (ver Limitaciones). La amplitud se normalizó a la media de los picos de RMS de las repeticiones válidas (VL 1.307 mV, BF 0.045 mV). Por eso los porcentajes indican la activación relativa de cada músculo y no son comparables entre músculos.

En el enfriamiento, el RMS volvió a valores cercanos al reposo en ambos músculos (VL 0.022 frente a 0.016 mV; BF 0.007 frente a 0.005 mV).

### Activación por fase de la sentadilla

**Tabla R2.** RMS medio por fase en las 49 repeticiones válidas (media ± DE, % de la referencia de cada músculo).

| Fase | VL (% ref) | VL (mV) | BF (% ref) | BF (mV) |
| --- | --- | --- | --- | --- |
| Inicio | 16.5 ± 13.3 | 0.216 | 33.0 ± 11.9 | 0.015 |
| Pico de contracción | 79.6 ± 11.4 | 1.040 | 82.3 ± 12.6 | 0.037 |
| Recuperación | 21.7 ± 17.1 | 0.283 | 36.7 ± 12.6 | 0.017 |

En el VL, la activación en el pico de contracción fue unas 4.8 veces la del inicio, 3.7 veces la de la recuperación y unas 66 veces la del reposo (1.2 %). El BF también alcanzó su máximo en el pico, pero en valores absolutos su activación fue mucho menor: en el pico, 0.037 mV frente a 1.040 mV del VL. Además, su activación fue más pareja a lo largo de la repetición (33–37 % fuera del pico, contra 17–22 % del VL). El patrón promedio por repetición (figura 06) muestra dos ráfagas en ambos músculos, cerca del 30 % y del 50 % de la repetición.

### Frecuencia mediana y fatiga

**Tabla R3.** MDF media por serie (repeticiones válidas, media ± DE).

| Serie | VL (Hz) | BF (Hz) |
| --- | --- | --- |
| 1 | 49.5 ± 12.3 | 91.6 ± 17.2 |
| 2 | 50.7 ± 13.4 | 95.4 ± 16.3 |
| 3 | 49.6 ± 12.0 | 96.1 ± 17.5 |

La MDF del VL no mostró una tendencia entre series: la diferencia entre series (≤ 1.2 Hz) es mucho menor que su variabilidad dentro de cada serie (DE de 12–13 Hz). La MDF del BF subió ligeramente. Dentro de cada repetición, la MDF del VL fue más baja en el pico (39.9 Hz) que en el inicio (45.8 Hz) y en la recuperación (63.9 Hz). La MDF del BF en las series (92–96 Hz) es parecida a la del reposo (~100 Hz), lo que indica que la señal que queda en ese canal tiene un componente importante de ruido.

### Latencia de inicio

La latencia de inicio solo es medible si el músculo está por debajo del umbral (media + 3 DE del reposo: VL 0.021 mV, BF 0.006 mV) al empezar la ventana de búsqueda, 0.5 s antes de la repetición. Esto ocurrió en 7 de las 98 combinaciones de repetición válida y músculo (VL 2, BF 5). En las otras 91, la envolvente no volvió a bajar del umbral entre una repetición y la siguiente, porque a 2 s por repetición el músculo no alcanza a relajarse. Con tan pocos casos, la latencia no se reporta como resultado.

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

La piel sobre el VL no se calentó. Al final de la prueba estaba 0.58 °C más fría que en T1, y el muslo de control bajó menos de la mitad (−0.23 °C). Después de las series el patrón fue el mismo: −0.29 °C sobre el VL frente a −0.13 °C en el control. El enfriamiento fue, por lo tanto, mayor sobre el músculo que trabajó, aunque el muslo de control no es un control ideal (limitación 11). T1 y T2, tomadas en reposo con unos 16 s de diferencia, difirieron como máximo 0.07 °C. Todos los cambios observados están muy por debajo de la exactitud absoluta típica de este tipo de cámaras (±2 °C), así que deben leerse como tendencias.

Al comparar la temperatura con la activación EMG de la etapa que acababa de terminar, no hubo una relación entre ambas. Después de las series (RMS del VL 0.52 mV) el ΔT fue de −0.29 °C, y después del reposo (0.016 mV) fue de −0.04 °C.

### Contraste con las hipótesis

| Hipótesis | Resultado |
| --- | --- |
| El RMS del VL es mayor en el pico que en el inicio, la recuperación y el reposo | Se cumple (79.6 % frente a 16.5 %, 21.7 % y 1.2 %) |
| El BF tiene menor activación que el VL (co-contracción) | Se cumple en amplitud absoluta (0.023 frente a 0.52 mV en las series) |
| La MDF disminuye de una serie a otra por fatiga | No se cumple (VL 49.5, 50.7 y 49.6 Hz) |
| En el enfriamiento el RMS regresa a los valores de reposo | Se cumple en ambos músculos |
| La piel sobre el VL se calienta después de las sentadillas | No se cumple (−0.29 °C en T6; el control cambió −0.13 °C) |

## Limitaciones

1. **Un solo participante.** Los resultados describen a S01 y no se pueden generalizar. Las repeticiones y ventanas de un mismo registro no son independientes, por lo que no se aplicaron pruebas estadísticas inferenciales; los resultados son descriptivos.
2. **CVM no válida como referencia.** El RMS de la CVM (VL 0.060 mV en su mejor ventana de 500 ms) fue unas 20 veces menor que el de los picos de las sentadillas. Probablemente la contracción isométrica de pie no logró una activación máxima. Por eso no se pudo expresar la amplitud en %CVM, como pide el protocolo, y se normalizó a la media de los picos de las repeticiones válidas. Esa normalización sirve para comparar fases y series dentro de cada músculo, pero no entre músculos.
3. **Saturación y fuga entre canales.** El canal 1 llegó casi a los extremos del rango del ADC durante las sentadillas, y una fracción de su señal (~20 %) apareció en el canal 2. La fuga se corrigió por software, estimándola en ventanas de 0.5 s. La señal del BF que se reporta es la que queda después de esa corrección. Cualquier actividad real del BF que coincidiera exactamente con la del VL también se habría restado, así que la activación del BF podría estar subestimada. Su MDF parecida a la del reposo indica que el residuo tiene mucho ruido.
4. **Artefacto de movimiento.** Las excursiones grandes del canal 1 durante las sentadillas incluyen artefacto de movimiento de los cables, además de actividad muscular. Esto también puede explicar la MDF baja (≈ 40 Hz) en el pico de las sentadillas.
5. **Ritmo distinto al protocolo.** Cada repetición duró unos 2 s, en lugar de los 4 s (2 s de bajada y 2 s de subida) marcados por el metrónomo. Las fases definidas como tercios de la repetición son, por lo tanto, aproximadas.
6. **Sin marcas del metrónomo ni del movimiento.** No se registraron las señales del metrónomo ni el ángulo de la rodilla. Las repeticiones se segmentaron con los picos de la envolvente del VL. La latencia de inicio solo fue medible en 7 de 98 casos, porque la envolvente casi nunca bajó del umbral entre repeticiones.
7. **Eventos reconstruidos.** Las marcas de inicio y fin de cada etapa y la hora de los termogramas se reconstruyeron después de la sesión, a partir de los cambios de actividad del EMG y del orden de las fotos. Las imágenes no tenían hora en sus metadatos.
8. **Escala de amplitud nominal.** No se midió la relación voltios/cuenta del ADC ni la ganancia real de la cadena, así que los valores en mV son aproximados. Los porcentajes y las comparaciones dentro de cada músculo no dependen de esta escala.
9. **Calidad de la transmisión.** El hueco más largo fue de 130 ms, por encima del límite de 20 ms, y una repetición se excluyó por esa causa. La pérdida total de tramas fue baja (0.11 %).
10. **Termografía.**
    - El encuadre se desplazó entre capturas y en T5–T7 la participante quedó más cerca de la cámara. La alineación (solo traslación) compensa el desplazamiento pero no el cambio de escala; en T5 y T7 su calidad fue baja. La primera versión del análisis usaba correlación de fase, que en T3–T7 dio corrimientos inconsistentes con la imagen; se sustituyó por la correlación de bordes y los ΔT del control cambiaron hasta 0.23 °C.
    - No se tomaron capturas repetidas en reposo; la repetibilidad se estimó solo con T1 y T2.
    - No se registraron la temperatura ambiente ni la temperatura reflejada.
    - La exportación original de T1 tenía un error de unos −20 °C y se volvió a exportar.
    - Los cambios medidos (≤ 0.6 °C) están muy por debajo de la exactitud absoluta típica de este tipo de cámaras.
11. **ROI de control en la pierna lesionada.** La ROI de control está en el muslo izquierdo, que tiene una lesión de fibrosis y llevaba kinesiotape en la cara lateral del muslo y la rodilla. La lesión puede alterar la perfusión y la temperatura de la piel, y la cinta tiene una emisividad distinta a la de la piel y aísla la zona que cubre. Por eso el muslo izquierdo no es un control ideal del derecho, y la comparación entre el VL y el control debe tomarse con cautela.
12. **Tiempo de preparación no medido.** No se registró con cronómetro el tiempo de preparación de la sesión, que pide el primer objetivo específico. Solo se tiene la referencia de las pruebas preliminares (7–12 min).
