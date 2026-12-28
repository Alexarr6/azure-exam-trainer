import type { StudyQuestion } from '@/lib/study';

function example(number: number, questionText: string, choices: string[], finalAnswer: string, explanation: string): StudyQuestion {
  return {
    id: `example-${number}`,
    sourceOrdinal: number,
    sourcePage: null,
    questionText,
    explanation,
    finalAnswer,
    referencesRaw: null,
    flags: [],
    needsReview: false,
    options: choices.map((text, index) => {
      const label = String.fromCharCode(65 + index);
      return { id: label, label, text, isCorrect: finalAnswer.split(',').includes(label) };
    }),
  };
}

export const exampleQuestions = [
  example(1, 'Un equipo necesita guardar miles de fotos y descargarlas por su nombre. ¿Qué tipo de almacenamiento encaja mejor?',
    ['Una cola de mensajes', 'Un almacén de objetos', 'Una memoria caché temporal'], 'B',
    'Un almacén de objetos permite guardar cada foto como una unidad independiente y recuperarla mediante una clave.'),
  example(2, 'Una tienda añade más instancias de su aplicación durante una campaña. ¿Qué está haciendo?',
    ['Escalado horizontal', 'Escalado vertical', 'Compresión de archivos'], 'A',
    'El escalado horizontal cambia el número de instancias. El vertical cambia la capacidad de una instancia.'),
  example(3, 'Quieres comparar el uso de dos servidores durante una semana. Elige dos métricas que te ayudarían a medir su carga.',
    ['Porcentaje de CPU', 'Nombre del propietario', 'Memoria utilizada', 'Nombre de la región'], 'A,C',
    'La CPU y la memoria indican el uso de recursos a lo largo del tiempo. El propietario y la región son atributos descriptivos.'),
  example(4, 'Un informe agrupa el coste por departamento. ¿Qué dato añadirías a los recursos para facilitar esa agrupación?',
    ['Una copia del informe', 'Una IP adicional', 'Una etiqueta de departamento'], 'C',
    'Una etiqueta permite asociar una categoría común a los recursos de un mismo departamento.'),
  example(5, 'Una aplicación recibe pedidos y otra los tramita a su propio ritmo. ¿Qué componente permite separar ambas tareas?',
    ['Una cola de mensajes', 'Una hoja de estilos', 'Un nombre de dominio'], 'A',
    'La cola guarda los mensajes pendientes hasta que el proceso encargado pueda recogerlos.'),
];
