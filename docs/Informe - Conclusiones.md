# Conclusiones

El sistema de dos canales diseñado por el equipo permitió identificar en el tiempo la activación del vasto lateral y relacionarla con las fases de la sentadilla con peso corporal. El objetivo general se cumplió para el VL. Para el bíceps femoral y para la relación con la temperatura de la piel se cumplió solo de forma parcial, por limitaciones de adquisición y de protocolo que este piloto permitió identificar.

**Respecto a los objetivos específicos:**

1. **Tiempo de preparación.** En la sesión de S01 no se registró con cronómetro el tiempo de preparación. Como referencia, en las pruebas preliminares, conectar el sistema, preparar la piel, colocar los electrodos y verificar la señal tomó de 7 a 12 min. Este objetivo queda pendiente de medirse en las siguientes sesiones.

2. **Registro simultáneo de VL y BF.** Se registraron ambos músculos al mismo tiempo durante todo el protocolo (295.5 s a 2000 Hz por canal), con una pérdida de tramas del 0.11 %. Se identificaron 58 repeticiones en las tres series; 49 fueron válidas para el análisis.

3. **Procesamiento fuera de línea.** Se aplicó la cadena completa: offset, filtrado, rectificación, RMS en ventanas de 500 ms y envolvente. Además, el procesamiento tuvo que corregir una fuga del canal 1 hacia el canal 2 del ADC. Sin esa corrección, la comparación entre músculos no habría sido válida. La normalización a la CVM no fue posible, porque la CVM no alcanzó una activación máxima. Se normalizó a la media de los picos de las repeticiones.

4. **Parámetros por fase y serie.**
   - El RMS del VL fue máximo en la fase de pico de contracción (79.6 % de la referencia, frente a 16.5 % en el inicio y 21.7 % en la recuperación), lo que confirma la hipótesis principal.
   - El BF tuvo una activación absoluta mucho menor (0.023 frente a 0.52 mV), con su máximo también en el pico, compatible con co-contracción.
   - La frecuencia mediana no disminuyó entre series, así que no se detectó fatiga.
   - El RMS volvió a valores de reposo en el enfriamiento.
   - La latencia de inicio solo fue medible en 7 de 98 casos, porque el músculo no se relajó entre repeticiones.

5. **Termografía.**
   - Se obtuvieron los 7 termogramas y se alinearon entre sí.
   - La piel sobre el VL no se calentó después de las sentadillas: se enfrió 0.29 °C en T6 y 0.58 °C en T7, más del doble que el muslo de control (0.13 y 0.23 °C).
   - No se encontró una relación clara por etapa entre el cambio de temperatura y la activación EMG.
   - Con un ejercicio tan corto, la termografía de la vista anterior no reflejó la activación del VL.

**Para las siguientes etapas:**

- **Ganancia:** bajar la ganancia del canal 1 para evitar saturación y fuga entre canales.
- **CVM:** hacerla contra resistencia, para que sirva como referencia de normalización.
- **Ritmo:** respetar los 4 s por repetición del metrónomo.
- **Marcas:** registrar los eventos en vivo, más una señal del metrónomo o del ángulo de la rodilla.
- **Termografía:**
  - tomar capturas repetidas en reposo;
  - registrar la temperatura de la sala;
  - prolongar el ejercicio o el seguimiento posterior, para que la termografía pueda mostrar una respuesta local.

Con estos ajustes, el mismo sistema y el mismo procesamiento pueden aplicarse a más participantes para pasar de un análisis descriptivo de un solo sujeto a uno comparativo.
