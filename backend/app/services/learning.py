import json
import re
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Note, Quiz, QuizQuestion, TranscriptSegment
from ..security import iso

STOPWORDS = {
    "about", "after", "again", "also", "and", "are", "because", "been", "before", "being",
    "between", "both", "but", "can", "could", "did", "does", "each", "for", "from", "have",
    "her", "here", "him", "his", "how", "into", "its", "just", "more", "most", "not", "now",
    "only", "our", "out", "over", "she", "some", "than", "that", "the", "their", "them",
    "then", "there", "these", "they", "this", "those", "through", "was", "were", "what",
    "when", "where", "which", "while", "with", "would", "you", "your",
}
WORD = re.compile(r"[A-Za-z]{5,}")


def build_learning_materials(db: Session, session_id: int, language: str, enabled: bool) -> None:
    if not enabled:
        return
    existing = db.scalar(select(Note.id).where(Note.session_id == session_id, Note.kind == "summary"))
    if existing:
        return
    segments = db.scalars(
        select(TranscriptSegment)
        .where(TranscriptSegment.session_id == session_id, TranscriptSegment.speaker_role == "teacher")
        .order_by(TranscriptSegment.id)
    ).all()
    sentences = [segment.original_text.strip() for segment in segments if segment.original_text.strip()]
    if not sentences:
        return
    summary = "Extracted from the lecture transcript.\n\n" + " ".join(sentences)
    if len(summary) > 4000:
        summary = summary[:3997] + "..."
    db.add(Note(
        session_id=session_id,
        title="Lecture summary",
        body=summary,
        language=language or "en",
        kind="summary",
        created_at=iso(),
    ))
    counts = Counter()
    for sentence in sentences:
        for word in WORD.findall(sentence):
            token = word.lower()
            if token not in STOPWORDS:
                counts[token] += 1
    terms = [{"term": term, "count": count} for term, count in counts.most_common(12) if count >= 1]
    db.add(Note(
        session_id=session_id,
        title="Key terms",
        body=json.dumps(terms),
        language=language or "en",
        kind="key_terms",
        created_at=iso(),
    ))
    _build_quiz(db, session_id, sentences, terms)
    db.commit()


def _build_quiz(db: Session, session_id: int, sentences: list[str], terms: list[dict]) -> None:
    if db.scalar(select(Quiz.id).where(Quiz.session_id == session_id)):
        return
    bank = [item["term"] for item in terms]
    questions = []
    for sentence in sentences:
        words = [word for word in WORD.findall(sentence) if word.lower() not in STOPWORDS]
        if not words:
            continue
        answer = words[0]
        distractors = [word for word in bank if word.lower() != answer.lower()][:2]
        if len(distractors) < 2:
            continue
        options = [answer, distractors[0], distractors[1]]
        prompt = re.sub(re.escape(answer), "_____", sentence, count=1, flags=re.IGNORECASE)
        questions.append((prompt, options, 0))
        if len(questions) == 3:
            break
    if not questions:
        return
    quiz = Quiz(session_id=session_id, title="Review from this lecture", created_at=iso())
    db.add(quiz)
    db.flush()
    for index, (prompt, options, correct) in enumerate(questions):
        db.add(QuizQuestion(
            quiz_id=quiz.id,
            prompt=prompt,
            options_json=json.dumps(options),
            correct_index=correct,
            position=index,
        ))
