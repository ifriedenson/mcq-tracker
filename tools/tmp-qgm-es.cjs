"use strict";
const fs = require("fs");
const f = "tools/i18n-frag/quiz-generator-modal.json";
const j = JSON.parse(fs.readFileSync(f, "utf8"));
const fix = {
 "quiz-generator-modal_0001": "Mis notas",
 "quiz-generator-modal_0002": "Mi instrucción (conocimiento propio de la IA)",
 "quiz-generator-modal_0003": "PDF en mi vault",
 "quiz-generator-modal_0004": "Texto que pego",
 "quiz-generator-modal_0005": "Buscar o generar preguntas de cuestionario",
 "quiz-generator-modal_0006": "Pide el tipo de pregunta que quieras, usa tus notas o dale un PDF o un texto pegado. Los borradores se muestran aquí primero; no se escribe nada hasta que confirmes.",
 "quiz-generator-modal_0007": "Activa primero las funciones de IA y elige un proveedor en Ajustes → MCQ Tracker → IA. No se envía nada hasta que pulses Generar borrador.",
 "quiz-generator-modal_0008": "¿De dónde salen las preguntas?",
 "quiz-generator-modal_0009": "Origen de las preguntas",
 "quiz-generator-modal_0010": "p. ej., 10 preguntas de lectura estilo SAT sobre ciencias sociales, dificultad media, cuatro opciones",
 "quiz-generator-modal_0011": "Instrucción de preguntas",
 "quiz-generator-modal_0012": "Nombra la asignatura, el nivel, el estilo de examen, la dificultad o la preferencia de origen. Ejemplos: «preguntas difíciles de biología sobre membranas» o «preguntas de historia en estilo documental».",
 "quiz-generator-modal_0013": "Carpetas de origen (separadas por comas; en blanco significa todo el vault)",
 "quiz-generator-modal_0014": "Clases, Notas/Bio",
 "quiz-generator-modal_0015": "Carpetas de origen",
 "quiz-generator-modal_0016": "¿Cuántas?",
 "quiz-generator-modal_0017": "{n} preguntas",
 "quiz-generator-modal_0018": "Idioma de salida",
 "quiz-generator-modal_0019": "Tipos de pregunta",
 "quiz-generator-modal_0020": "Las preguntas son originales y pueden estar mal. Antes de ver la lista pasa una verificación ciega de respuestas, y puedes desmarcar lo que sea antes de Crear preguntas.",
 "quiz-generator-modal_0021": "Cancelar",
 "quiz-generator-modal_0022": "Generar borrador",
 "quiz-generator-modal_0023": "PDF de origen (hasta {MAX_PDF_SOURCES})",
 "quiz-generator-modal_0024": "Añadir un PDF de origen",
 "quiz-generator-modal_0025": "Quitar",
 "quiz-generator-modal_0026": "Quitar {path}",
 "quiz-generator-modal_0027": "Aún no hay PDF elegido. Añade uno o elige otro origen arriba.",
 "quiz-generator-modal_0028": "Lee hasta 40 páginas de cada PDF, en local. El texto solo se envía al pulsar Enviar petición.",
 "quiz-generator-modal_0029": "Texto de origen",
 "quiz-generator-modal_0030": "Pega una sección del libro, un artículo, una guía de estudio o tus notas…",
 "quiz-generator-modal_0031": "Texto de origen",
 "quiz-generator-modal_0032": "Listo para enviar",
 "quiz-generator-modal_0033": "La estimación usa la instrucción que se enviará y tus precios locales de modelo. No es una factura.",
 "quiz-generator-modal_0034": "Atrás",
 "quiz-generator-modal_0035": "Enviar petición",
 "quiz-generator-modal_0036": "Atrás",
 "quiz-generator-modal_0037": "Crear preguntas",
};
for (const [k, v] of Object.entries(fix)) {
  if (!j[k]) throw new Error("missing " + k);
  j[k].es = v;
}
const add = (k, en, es, ctx, vars) => { j[k] = { en, es, ctx, vars }; };
add("quiz-generator-modal_0038", "Output language", "Idioma de salida", "aria", []);
add("quiz-generator-modal_0039", "Up to {max} characters. The text is not saved to settings.", "Hasta {max} caracteres. El texto no se guarda en los ajustes.", "hint", ["max"]);
add("quiz-generator-modal_0040", "Model: {model} · {source}. No request has been sent yet.", "Modelo: {model} · {source}. Aún no se ha enviado nada.", "estimate", ["model", "source"]);
add("quiz-generator-modal_0041", "not configured", "sin configurar", "model fallback", []);
add("quiz-generator-modal_0042", "Estimated cost: {total} ({input} input + up to {output} reply at local prices; an estimate, not an invoice).", "Coste estimado: {total} ({input} de entrada + hasta {output} de respuesta a precios locales; es una estimación, no una factura).", "estimate", ["total", "input", "output"]);
add("quiz-generator-modal_0043", "~{input} input tokens + up to {output} reply tokens.", "~{input} tokens de entrada + hasta {output} tokens de respuesta.", "estimate", ["input", "output"]);
add("quiz-generator-modal_0044", "No local price for {model}. Add one under Settings → AI to see a cost estimate before sending. This request is ~{input} input tokens plus up to {output} reply tokens.", "Sin precio local para {model}. Añade uno en Ajustes → IA para ver una estimación antes de enviar. Esta petición es ~{input} tokens de entrada más hasta {output} tokens de respuesta.", "estimate", ["model", "input", "output"]);
add("quiz-generator-modal_0045", "this model", "este modelo", "model fallback", []);
add("quiz-generator-modal_0046", "Write a question brief first, for example “10 SAT-style reading questions on social science”.", "Escribe primero una instrucción de preguntas, por ejemplo «10 preguntas de lectura estilo SAT sobre ciencias sociales».", "error", []);
add("quiz-generator-modal_0047", "Choose at least one PDF, or switch to another source.", "Elige al menos un PDF, o cambia a otro origen.", "error", []);
add("quiz-generator-modal_0048", "Paste some source text first, or switch to another source.", "Pega primero un texto de origen, o cambia a otro origen.", "error", []);
add("quiz-generator-modal_0049", "Preparing the request…", "Preparando la petición…", "busy", []);
add("quiz-generator-modal_0050", "Drafting questions in {language}…", "Redactando preguntas en {language}…", "busy", ["language"]);
add("quiz-generator-modal_ready.one", "Ready to write {count} question", "{count} pregunta lista para escribir", "preview heading", ["count"]);
add("quiz-generator-modal_ready.other", "Ready to write {count} questions", "{count} preguntas listas para escribir", "preview heading", ["count"]);
add("quiz-generator-modal_type_multi", "select all", "seleccionar todo", "draft type", []);
add("quiz-generator-modal_type_tf", "true/false", "verdadero/falso", "draft type", []);
add("quiz-generator-modal_type_mcq", "multiple choice", "opción múltiple", "draft type", []);
add("quiz-generator-modal_draft_item", "{question} ({type}, answer {answer})", "{question} ({type}, respuesta {answer})", "draft row", ["question", "type", "answer"]);
add("quiz-generator-modal_more", "…and {rest} more.", "…y {rest} más.", "preview", ["rest"]);
add("quiz-generator-modal_drafted", "Drafted from {source} in {language}. Nothing was written yet.", "Borrador a partir de {source} en {language}. Aún no se ha escrito nada.", "preview", ["source", "language"]);
add("quiz-generator-modal_checks.one", "{count} independent answer check ran", "{count} verificación ciega de respuestas", "preview", ["count"]);
add("quiz-generator-modal_checks.other", "{count} independent answer checks ran", "{count} verificaciones ciegas de respuestas", "preview", ["count"]);
add("quiz-generator-modal_disputed.one", "{count} disagreed and is marked for review", "{count} no coincide y queda marcada para repasar", "preview", ["count"]);
add("quiz-generator-modal_disputed.other", "{count} disagreed and are marked for review", "{count} no coinciden y quedan marcadas para repasar", "preview", ["count"]);
add("quiz-generator-modal_dropped.one", "{count} dropped", "{count} descartada", "preview", ["count"]);
add("quiz-generator-modal_dropped.other", "{count} dropped", "{count} descartadas", "preview", ["count"]);
add("quiz-generator-modal_hint_notes", "Searches only the folders you choose. Relevant passages are selected locally and sent with the brief.", "Busca solo en las carpetas que elijas. Los pasajes relevantes se eligen en local y se envían con la instrucción.", "source hint", []);
add("quiz-generator-modal_hint_prompt", "Only your brief is sent. The AI writes original questions from its general knowledge; it does not browse the web.", "Solo se envía la instrucción. La IA redacta preguntas originales desde su conocimiento general; no navega por la web.", "source hint", []);
add("quiz-generator-modal_hint_pdfs", "Reads the PDF text locally, then sends it with the brief. PDFs with no readable text are skipped and reported instead of guessed at.", "Lee el texto del PDF en local y lo envía con la instrucción. Los PDF sin texto legible se omiten y se avisa en vez de adivinar.", "source hint", []);
add("quiz-generator-modal_hint_paste", "Only the text in the box is sent. It is not saved to settings.", "Solo se envía el texto del cuadro. No se guarda en los ajustes.", "source hint", []);
add("quiz-generator-modal_src_pdfs.one", "{count} PDF ({pages}, {chars} characters)", "{count} PDF ({pages}, {chars} caracteres)", "source summary", ["count", "pages", "chars"]);
add("quiz-generator-modal_src_pdfs.other", "{count} PDFs ({pages}, {chars} characters)", "{count} PDF ({pages}, {chars} caracteres)", "source summary", ["count", "pages", "chars"]);
add("quiz-generator-modal_src_pages.one", "{count} page", "{count} página", "source summary", ["count"]);
add("quiz-generator-modal_src_pages.other", "{count} pages", "{count} páginas", "source summary", ["count"]);
add("quiz-generator-modal_src_skipped.one", "{count} skipped PDF (no readable text)", "{count} PDF omitido (sin texto legible)", "source summary", ["count"]);
add("quiz-generator-modal_src_skipped.other", "{count} skipped PDFs (no readable text)", "{count} PDF omitidos (sin texto legible)", "source summary", ["count"]);
add("quiz-generator-modal_src_pasted", "your pasted text ({chars} characters)", "el texto pegado ({chars} caracteres)", "source summary", ["chars"]);
add("quiz-generator-modal_src_brief", "your brief and the AI's general knowledge (no source text)", "la instrucción y el conocimiento general de la IA (sin texto de origen)", "source summary", []);
add("quiz-generator-modal_src_notes.one", "{count} note{from}", "{count} nota{from}", "source summary", ["count", "from"]);
add("quiz-generator-modal_src_notes.other", "{count} notes{from}", "{count} notas{from}", "source summary", ["count", "from"]);
add("quiz-generator-modal_src_from.one", " from {count} passage", " de {count} pasaje", "source summary", ["count"]);
add("quiz-generator-modal_src_from.other", " from {count} passages", " de {count} pasajes", "source summary", ["count"]);
add("quiz-generator-modal_pdf_fallback", "PDF", "PDF", "fallback label", []);
add("quiz-generator-modal_noread", "no readable text", "sin texto legible", "fallback reason", []);
add("quiz-generator-modal_skipped.one", "Skipped PDF: {details}", "PDF omitido: {details}", "skipped line", ["details"]);
add("quiz-generator-modal_skipped.other", "Skipped PDFs: {details}", "PDF omitidos: {details}", "skipped line", ["details"]);
fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
console.log("total keys:", Object.keys(j).length);
console.log("missing es:", Object.keys(j).filter((k) => !j[k].es));
