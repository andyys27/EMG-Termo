# Métodos

## Diseño y participante

Estudio piloto exploratorio de medidas repetidas intra-sujeto, conforme al protocolo BI2005-EMG-Equipo 4 (versión 2.0). Participó una voluntaria de 20 años (código S01) con una lesión de fibrosis en la pierna izquierda. Firmó el consentimiento informado y respondió el cuestionario de salud previo, sin cumplir criterios de exclusión. Como indica el protocolo, los electrodos se colocaron en la pierna sin lesión: se evaluó la pierna derecha. La pierna izquierda llevaba kinesiotape sobre la cara lateral del muslo y la rodilla. La sesión se realizó el 25 de noviembre de 2026 en una sala a 20–24 °C, después de 10 minutos de aclimatación.

## Sistema de adquisición de EMG

**Etapa analógica.** El equipo diseñó un circuito de dos canales idénticos en PCB, alimentado con cuatro baterías de 9 V. Cada canal tiene:

- un amplificador de instrumentación AD620 (ganancia ≈ 107);
- un amplificador de aislamiento ISO124 de ganancia unitaria, que separa el lado del paciente del lado de adquisición;
- un filtro pasa-altas Sallen-Key de 2.º orden (fc ≈ 5 Hz) y un pasa-bajas Sallen-Key de 2.º orden (fc ≈ 312 Hz);
- un filtro notch twin-T a 60 Hz;
- una etapa de ganancia ajustable;
- un offset de 1.65 V para centrar la señal en el rango del ADC.

El electrodo de referencia de cada canal se conecta a un circuito de pierna derecha activa (DRL). Se usaron electrodos de Ag/AgCl con gel, colocados según SENIAM: vasto lateral (canal 1) a 2/3 de la línea entre la espina ilíaca anterosuperior y la cara lateral de la rótula, y bíceps femoral (canal 2) al 50 % de la línea entre la tuberosidad isquiática y el epicóndilo lateral de la tibia. Los electrodos de referencia se colocaron a los lados de la rodilla.

**Digitalización.** Una ESP32-C3 SuperMini digitaliza ambos canales con su ADC interno de 12 bits (atenuación de 12 dB, ≈ 3.1 V de escala completa). El ADC trabaja en modo continuo con DMA a 32 000 conversiones/s en total. Cada muestra es la suma de 8 conversiones consecutivas del mismo canal (sobremuestreo), lo que da 2000 muestras/s por canal y valores de 0 a 32 760. El firmware revisa cada bloque de 100 ms en busca de saturación, señal plana, offset fuera de rango y exceso de potencia a 60 Hz, y marca las tramas afectadas.

**Transmisión.** Las muestras se envían por Wi-Fi a la computadora en tramas UDP de 20 muestras por canal (10 ms), con encabezado, número de secuencia, marca de tiempo del nodo y CRC-16. Los comandos de control (conexión, medición del offset en reposo, inicio y fin del registro) van por TCP. La computadora detecta tramas perdidas, duplicadas o fuera de orden con el número de secuencia.

**Sincronización.** La computadora es el reloj maestro. Al inicio y al final del registro se intercambian 30 mensajes PING/PONG con el nodo. Con los 8 de menor tiempo de ida y vuelta se estiman el desfase y la deriva entre relojes (en S01: ida y vuelta de 8.1 ms y deriva de −1.5 ppm). Con ese modelo, cada muestra recibe una hora de la computadora, la misma que usan los eventos de la sesión.

## Procedimiento experimental

Se siguió la secuencia del protocolo en un registro EMG continuo:

1. reposo de pie (15 s);
2. contracción voluntaria máxima del muslo de pie, sin mover la rodilla (15 s);
3. descanso;
4. tres series de 20 sentadillas con peso corporal hasta 90° de flexión de rodilla, con brazos cruzados y descansos de ≈ 15 s entre series;
5. enfriamiento de pie y quieto.

La profundidad se verificó con goniómetro durante la familiarización. Las sentadillas se hicieron a un ritmo de ≈ 2 s por repetición, más rápido que los 4 s que pide el protocolo (ver Limitaciones). El registro EMG duró 295.5 s.

Antes y después de las etapas se tomaron 7 termogramas (T1 a T7):

| Momento | Cuándo |
| --- | --- |
| T1 / T2 | Antes y después del reposo |
| T3 / T4 | Antes y después de la CVM |
| T5 | Antes de la serie 1 |
| T6 | Después de la serie 3 |
| T7 | Al final del enfriamiento |

Las marcas de inicio y fin de cada etapa se reconstruyeron después de la sesión, a partir de los cambios de actividad del EMG (RMS en ventanas de 0.5 s). La hora de cada termograma se asignó según el orden de las capturas y la secuencia del protocolo.

## Termografía infrarroja

Se usó una cámara FOTRIC TK6 con emisividad de 0.98, colocada en tripié a 1.43 m del participante y perpendicular a los muslos. Todas las capturas son de la vista anterior. Cada captura se exportó con el software AnalyzIR como matriz radiométrica de 384 × 288 píxeles en °C.

Las regiones de interés (ROI) son rectángulos definidos sobre T1:

| ROI | Ubicación | Píxeles |
| --- | --- | --- |
| VL | Franja medial contigua a los electrodos del vasto lateral | 30 × 75 |
| Rodilla | Rótula, entre los electrodos de referencia | 30 × 34 |
| Control | Zona homóloga del muslo izquierdo (lesionado, con kinesiotape), sin electrodos | 30 × 75 |

Los píxeles de los electrodos se excluyeron de las ROI. Como la posición de la cámara y la postura cambiaron un poco entre capturas, cada termograma se alineó con T1 estimando su traslación con la correlación normalizada de la magnitud del gradiente (los bordes del cuerpo y de la escena, que no cambian cuando la piel se calienta o se enfría), con una búsqueda a media resolución y un ajuste fino a resolución completa. Las ROI y las zonas excluidas se desplazaron esa misma cantidad, sin remuestrear las temperaturas.

En cada ROI se calcularon la temperatura media, máxima, mínima y la desviación estándar, y el cambio de la media respecto a T1 (ΔT). En cada captura también se identificaron las zonas de mayor y menor temperatura de la piel: los centroides del 2 % de píxeles más calientes y más fríos.

## Procesamiento de la señal EMG

El procesamiento se hizo fuera de línea en Python (NumPy, SciPy, pandas y Matplotlib). Todos los parámetros se leen de archivos de configuración versionados.

1. **Conversión a mV.** Las cuentas se convirtieron a voltaje referido al electrodo con la escala nominal del ADC y la ganancia nominal de la cadena. Se restó el offset medido en reposo.
2. **Corrección de la fuga entre canales.** Durante el ejercicio, una fracción de la señal del canal 1 aparecía en el canal 2, por el ADC compartido y multiplexado. En cada ventana de 0.5 s se estimó por mínimos cuadrados el coeficiente k de la regresión del canal 2 sobre el canal 1 (ambos filtrados entre 10 y 450 Hz), limitado a [0, 0.5]. Luego se restó k(t)·canal 1 al canal 2, interpolando k muestra a muestra.
3. **Filtrado.** Pasa-banda Butterworth de 4.º orden entre 20 y 300 Hz, con fase cero (doble pasada). El notch digital no se usó, porque el circuito ya atenúa los 60 Hz.
4. **Amplitud.** RMS en ventanas de 500 ms con 50 % de traslape. Envolvente lineal: rectificación de onda completa y pasa-bajas Butterworth de 4.º orden a 3 Hz, con fase cero.
5. **Segmentación de repeticiones.** Dentro de cada serie, las repeticiones se identificaron con los picos de la envolvente del vasto lateral. Los picos debían estar separados por al menos 0.6 veces la duración esperada de una repetición y superar el 30 % del rango de la envolvente. Los límites entre repeticiones se fijaron en el punto medio entre picos consecutivos. Cada repetición se dividió en tres fases de igual duración: inicio (0–33 %), pico de contracción (33–67 %) y recuperación (67–100 %).
6. **Exclusión.** Una repetición se excluyó si contenía muestras saturadas, un hueco de transmisión mayor a 20 ms o una duración a más de ±30 % de la mediana.
7. **Normalización.** El protocolo indica normalizar al RMS máximo de 500 ms dentro de la CVM, sin el primer y el último segundo. En S01 la CVM no fue una referencia válida, porque su RMS fue menor que el de las sentadillas. Por eso se normalizó a la media de los picos de RMS de las repeticiones válidas de cada músculo. Las tres referencias se guardaron para comparación.
8. **Frecuencia mediana (MDF).** Se calculó con el método de Welch (segmentos de hasta 512 muestras) dentro de la banda de 20–300 Hz, para cada etapa, repetición y fase.
9. **Latencia de inicio.** Se calculó como el primer instante en que la envolvente (pasa-bajas a 10 Hz) supera la media del reposo más 3 desviaciones estándar durante al menos 25 ms. La búsqueda empezó 0.5 s antes de cada repetición. La latencia solo se consideró medible si la envolvente estaba por debajo del umbral al empezar la ventana de búsqueda.
10. **Correlación entre canales.** Se calculó por etapa, para verificar que cada canal registra la actividad de su propio músculo.

## Relación entre EMG y temperatura

El ΔT del vasto lateral en cada momento termográfico se comparó con la activación EMG de la etapa que acababa de terminar:

| Momento | Etapa EMG comparada |
| --- | --- |
| T2 y T3 | Reposo |
| T4 | CVM |
| T5 | Descanso |
| T6 | Promedio de las tres series |
| T7 | Enfriamiento |

La comparación se hizo con tablas y gráficas de dispersión frente al RMS, el RMS normalizado y la MDF.

## Análisis estadístico

Al ser un solo participante, el análisis es descriptivo: media, desviación estándar, mediana y diagramas de caja por músculo, etapa, serie y fase, usando solo las repeticiones válidas. No se aplicaron pruebas inferenciales (Friedman o Wilcoxon), porque las repeticiones de un mismo registro no son observaciones independientes.

## Reproducibilidad

Todo el análisis se regenera desde los datos crudos con un solo comando (`python analysis/make_report.py --clean`). Junto con los resultados se guardan la versión del protocolo, el commit de git del código, las huellas SHA-256 de la configuración y de los datos crudos, y las versiones de Python y de las librerías.
