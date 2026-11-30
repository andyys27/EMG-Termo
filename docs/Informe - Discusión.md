# Discusión

El objetivo del estudio fue determinar si el sistema de dos canales diseñado por el equipo permite identificar en el tiempo los patrones de activación del vasto lateral (VL) y del bíceps femoral (BF) durante la sentadilla, y relacionarlos con las fases del movimiento y con la temperatura de la piel. En el piloto con S01, el sistema distinguió con claridad las etapas del protocolo y la estructura de cada repetición en el VL. También dejó ver problemas de adquisición y de ejecución que limitan la interpretación del BF, de la fatiga y de la normalización.

## Activación del vasto lateral por fase

La hipótesis principal se cumplió: el RMS del VL fue 4.8 veces mayor en la fase de pico que en la de inicio, 3.7 veces mayor que en la de recuperación y unas 66 veces mayor que en el reposo. Esto coincide con la biomecánica de la sentadilla: el cuádriceps controla la bajada de forma excéntrica y alcanza su mayor demanda cerca de la flexión máxima y al empezar la subida, cuando el momento flexor externo sobre la rodilla es mayor (Escamilla, 2001).

El patrón promedio por repetición muestra dos ráfagas dentro de cada ciclo, la mayor cerca de la mitad de la repetición. Como la segmentación se hizo con los picos de la envolvente y no con el ángulo de la rodilla, no se puede asignar cada ráfaga a un instante exacto del movimiento. Una interpretación posible es que la primera corresponde al frenado al final de la bajada y la segunda a la extensión concéntrica, pero confirmarlo requiere una señal de referencia del movimiento.

## Co-contracción del bíceps femoral

En amplitud absoluta, el BF tuvo una activación mucho menor que el VL (0.023 frente a 0.52 mV en las series), como se esperaba para un músculo que en la sentadilla actúa sobre todo como estabilizador (Escamilla, 2001). El BF también alcanzó su máximo en la fase de pico, lo que concuerda con una co-contracción que estabiliza la rodilla cuando la carga es mayor.

Este resultado depende de la corrección de la fuga entre canales. Sin corregir, el canal 2 copiaba la señal del canal 1 (r = 0.99 en las series) y habría sugerido que el BF se activaba igual que el VL. La corrección resta en cada ventana la parte del canal 2 que se explica linealmente por el canal 1. Si una parte de la activación real del BF coincidió en el tiempo y en la forma con la del VL, también se restó, por lo que el BF puede estar subestimado. Su frecuencia mediana en las series (92–96 Hz), parecida a la del reposo, indica además que la señal que queda tiene un componente importante de ruido. La co-contracción observada debe tomarse como una tendencia, no como una medición confiable de la activación del BF.

## Fatiga

La hipótesis de fatiga no se cumplió: la frecuencia mediana del VL fue prácticamente igual en las tres series (49.5, 50.7 y 49.6 Hz). La disminución de la MDF se asocia con la caída de la velocidad de conducción de las fibras durante contracciones sostenidas o intensas (De Luca, 1997; Merletti y Parker, 2004).

Hay tres explicaciones posibles, que no se excluyen entre sí:

1. **Poca carga.** Tres series de 20 sentadillas con el propio peso y descansos breves probablemente no bastan para producir fatiga apreciable en un adulto joven y sano.
2. **Contracciones dinámicas.** La MDF es más difícil de interpretar en contracciones dinámicas que en isométricas, porque cambian la longitud del músculo, la posición de los electrodos respecto a las fibras y el nivel de reclutamiento a lo largo del ciclo.
3. **Artefacto de movimiento.** La MDF del VL fue más baja en el pico (≈ 40 Hz) que en el resto de la repetición. Esto puede reflejar artefacto de baja frecuencia, más que un fenómeno fisiológico.

Para medir fatiga en un estudio posterior convendría añadir una contracción isométrica estandarizada antes y después del ejercicio.

## Recuperación

En el enfriamiento, el RMS de ambos músculos volvió a valores cercanos al reposo, como se esperaba. Esto indica que la actividad registrada durante el ejercicio corresponde al movimiento y no a una deriva del sistema o de la interfaz electrodo-piel. El pequeño exceso respecto al reposo (VL 0.022 frente a 0.016 mV) puede deberse a ajustes posturales al terminar la última serie.

## Temperatura de la piel

La hipótesis térmica no se cumplió: la piel sobre el VL no se calentó después de las sentadillas, sino que se enfrió ligeramente (−0.29 °C en T6 y −0.58 °C en T7). El muslo de control también se enfrió, pero menos de la mitad (−0.13 y −0.23 °C). Que el enfriamiento fuera mayor sobre el músculo que trabajó sugiere una respuesta local al ejercicio, además del descenso general de la sala. Esta comparación tiene dos salvedades. El muslo de control es el izquierdo, que tiene una lesión de fibrosis y llevaba kinesiotape, así que su temperatura puede no seguir la misma dinámica que la de un muslo sano. Además, en T5 y T7 la alineación de las imágenes fue de baja calidad, porque la participante quedó más cerca de la cámara. Aun así, la piel sobre el VL derecho se enfrió en términos absolutos, y eso por sí solo contradice la hipótesis.

Un enfriamiento mayor sobre el músculo activo es compatible con lo descrito en la literatura: al inicio del ejercicio, la temperatura de la piel puede bajar por vasoconstricción cutánea y por la redistribución del flujo sanguíneo hacia los músculos activos. El calentamiento local suele aparecer con ejercicios más largos o intensos, o durante la recuperación (Fernández-Cuevas et al., 2015). La duración total del ejercicio en este piloto (≈ 2 min de sentadillas y ≈ 5 min de prueba) puede haber sido demasiado corta para producir un aumento medible. También influyen factores de la sala que no se controlaron por completo, como la temperatura ambiente y las corrientes de aire, que no quedaron registradas.

Los cambios observados (< 0.6 °C) están muy por debajo de la exactitud absoluta típica de este tipo de cámaras, aunque por encima de la diferencia entre dos capturas en reposo (0.07 °C). Por eso solo se pueden interpretar como tendencias dentro de la misma sesión. La relación entre ΔT y activación EMG no mostró un patrón claro por etapa: el mayor descenso sobre el VL ocurrió al final del enfriamiento, no inmediatamente después de las series.

## Desempeño del sistema y del protocolo

En cuanto al diseño, el piloto confirma que la cadena AD620–ISO124–filtros–ESP32 registra EMG de superficie con la resolución temporal necesaria para separar repeticiones de 2 s y sus fases. También muestra que la transmisión inalámbrica a 2 kHz por canal es viable: se perdió el 0.11 % de las tramas.

El piloto también dejó tres lecciones para siguientes sesiones:

1. **Ganancia del canal 1.** Fue excesiva para la sentadilla. La señal llegó casi a los extremos del rango del ADC, lo que provocó saturación y la fuga hacia el canal 2. Bajar la ganancia, o leer los canales en un orden que reduzca la interferencia, evitaría corregirla por software.
2. **Contracción voluntaria máxima.** La CVM, de pie y sin mover la rodilla, no produjo una activación máxima. En la práctica preliminar con el mismo músculo, la CVM sí superó a la sentadilla (la sentadilla alcanzó el 53 % de la CVM), lo que sugiere que el problema estuvo en la ejecución o en la instrucción, no en el circuito. Una CVM contra resistencia, por ejemplo una extensión de rodilla isométrica sentado, sería una referencia más confiable.
3. **Ritmo y marcas.** Las repeticiones duraron la mitad de lo planeado, y las marcas de las etapas tuvieron que reconstruirse a partir del EMG. Seguir el metrónomo y marcar los eventos en vivo durante la sesión permitiría definir las fases por tiempo y medir la latencia de inicio, que en este piloto solo fue medible en 7 de 98 casos.

En conjunto, el sistema cumple su propósito principal: identificar en el tiempo la activación del VL y relacionarla con las fases de la sentadilla. La comparación con el BF, la normalización a la CVM, la fatiga y la relación con la temperatura requieren corregir los aspectos de adquisición y de protocolo señalados antes de sacar conclusiones fisiológicas.
