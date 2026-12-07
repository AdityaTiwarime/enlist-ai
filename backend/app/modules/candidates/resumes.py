"""Resume checks, text extraction and skill suggestions.

- The file type is decided by its content (magic bytes), not its name or the browser's
  Content-Type, so a renamed executable is refused.
- Text is extracted from PDF (pypdf) and DOCX (python-docx). Scanned PDFs without a text
  layer are stored but marked "failed" (no OCR yet).
- Skills are suggested by matching a curated vocabulary. They are saved as unverified
  "resume_extracted" skills that a recruiter can edit or confirm: never treated as fact.
  (An LLM-based parser can replace `suggest_skills` later; the contract stays the same.)
"""

import io
import re
import zipfile
from dataclasses import dataclass

from docx import Document as DocxDocument
from pypdf import PdfReader
from pypdf.errors import PdfReadError

PDF = "application/pdf"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
MAX_TEXT_CHARS = 100_000


class ResumeError(Exception):
    pass


@dataclass(frozen=True)
class ParsedResume:
    content_type: str
    text: str | None  # None if no text could be extracted


def detect_type(data: bytes) -> str:
    if data.startswith(b"%PDF-"):
        return PDF
    if data.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                if "word/document.xml" in archive.namelist():
                    return DOCX
        except zipfile.BadZipFile:
            pass
    raise ResumeError("Upload a PDF or Word (.docx) resume")


def extract_text(data: bytes) -> ParsedResume:
    content_type = detect_type(data)
    text: str | None
    try:
        if content_type == PDF:
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise ResumeError("Password-protected PDFs can't be read")
            text = "\n".join((page.extract_text() or "") for page in reader.pages[:30])
        else:
            doc = DocxDocument(io.BytesIO(data))
            parts = [p.text for p in doc.paragraphs]
            for table in doc.tables:
                for row in table.rows:
                    parts.extend(cell.text for cell in row.cells)
            text = "\n".join(parts)
    except ResumeError:
        raise
    except (PdfReadError, KeyError, ValueError, zipfile.BadZipFile, OSError):
        raise ResumeError("This file looks damaged and couldn't be read") from None
    text = re.sub(r"[ \t]+", " ", text or "").strip()
    return ParsedResume(content_type, text[:MAX_TEXT_CHARS] or None)


# Canonical name -> patterns (case-insensitive, matched as whole tokens).
SKILLS: dict[str, tuple[str, ...]] = {
    "Python": ("python",),
    "Java": ("java",),
    "JavaScript": ("javascript", "js"),
    "TypeScript": ("typescript", "ts"),
    "C++": (r"c\+\+", "cpp"),
    "C#": (r"c#", "csharp"),
    "Go": ("golang", "go lang"),
    "Rust": ("rust",),
    "Kotlin": ("kotlin",),
    "SQL": ("sql",),
    "PostgreSQL": ("postgresql", "postgres"),
    "MySQL": ("mysql",),
    "MongoDB": ("mongodb", "mongo"),
    "Redis": ("redis",),
    "React": ("react", "react.js", "reactjs"),
    "Next.js": ("next.js", "nextjs"),
    "Angular": ("angular",),
    "Vue": ("vue", "vue.js"),
    "Node.js": ("node.js", "nodejs", "node"),
    "Django": ("django",),
    "Flask": ("flask",),
    "FastAPI": ("fastapi",),
    "Spring Boot": ("spring boot", "springboot"),
    "Docker": ("docker",),
    "Kubernetes": ("kubernetes", "k8s"),
    "AWS": ("aws", "amazon web services"),
    "Azure": ("azure",),
    "GCP": ("gcp", "google cloud"),
    "Terraform": ("terraform",),
    "Git": ("git", "github", "gitlab"),
    "CI/CD": ("ci/cd", "github actions", "jenkins"),
    "Linux": ("linux",),
    "REST APIs": ("rest api", "rest apis", "restful"),
    "GraphQL": ("graphql",),
    "Kafka": ("kafka",),
    "Spark": ("spark", "pyspark"),
    "Pandas": ("pandas",),
    "NumPy": ("numpy",),
    "Scikit-learn": ("scikit-learn", "sklearn"),
    "TensorFlow": ("tensorflow",),
    "PyTorch": ("pytorch",),
    "Machine Learning": ("machine learning",),
    "Deep Learning": ("deep learning",),
    "NLP": ("nlp", "natural language processing"),
    "LLMs": ("llm", "llms", "large language models"),
    "RAG": ("rag", "retrieval augmented generation", "retrieval-augmented generation"),
    "LangChain": ("langchain",),
    "Power BI": ("power bi", "powerbi"),
    "Tableau": ("tableau",),
    "Excel": ("excel",),
    "HTML": ("html", "html5"),
    "CSS": ("css", "css3", "tailwind"),
    "System Design": ("system design",),
    "Data Structures": ("data structures", "dsa"),
}

_PATTERNS = {
    name: re.compile(
        r"(?<![A-Za-z0-9])(?:"
        + "|".join(p if "\\" in p else re.escape(p) for p in pats)
        + r")(?![A-Za-z0-9+#])",
        re.IGNORECASE,
    )
    for name, pats in SKILLS.items()
}


def suggest_skills(text: str | None) -> list[str]:
    if not text:
        return []
    return [name for name, pattern in _PATTERNS.items() if pattern.search(text)]
