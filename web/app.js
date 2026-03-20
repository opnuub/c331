const STORAGE_KEY = "c331-quiz-state-v1";

const loadingState = document.querySelector("#loadingState");
const errorState = document.querySelector("#errorState");
const errorMessage = document.querySelector("#errorMessage");
const quizView = document.querySelector("#quizView");
const doneView = document.querySelector("#doneView");

const loadedCount = document.querySelector("#loadedCount");
const masteredCount = document.querySelector("#masteredCount");
const activeCount = document.querySelector("#activeCount");
const categoryFilterGrid = document.querySelector("#categoryFilterGrid");

const categoryPill = document.querySelector("#categoryPill");
const sourcePill = document.querySelector("#sourcePill");
const correctTally = document.querySelector("#correctTally");
const wrongTally = document.querySelector("#wrongTally");
const progressBar = document.querySelector("#progressBar");
const masteryLabel = document.querySelector("#masteryLabel");
const originText = document.querySelector("#originText");
const questionText = document.querySelector("#questionText");
const optionsGrid = document.querySelector("#optionsGrid");
const codeCard = document.querySelector("#codeCard");
const codeTitle = document.querySelector("#codeTitle");
const codeLanguage = document.querySelector("#codeLanguage");
const codeSnippet = document.querySelector("#codeSnippet");

const feedbackCard = document.querySelector("#feedbackCard");
const feedbackHeading = document.querySelector("#feedbackHeading");
const feedbackAnswer = document.querySelector("#feedbackAnswer");
const feedbackBody = document.querySelector("#feedbackBody");
const nextButton = document.querySelector("#nextButton");
const restartButton = document.querySelector("#restartButton");

const state = {
  questions: [],
  categories: [],
  selectedCategories: new Set(),
  meta: {},
  tick: 0,
  currentQuestion: null,
  currentOptions: [],
  answerLocked: false,
};

function defaultMeta() {
  return {
    correctCount: 0,
    wrongCount: 0,
    history: [],
    lastSeenTick: -9999,
  };
}

function getMeta(questionId) {
  if (!state.meta[questionId]) {
    state.meta[questionId] = defaultMeta();
  }
  return state.meta[questionId];
}

function saveProgress() {
  const payload = {
    meta: state.meta,
    tick: state.tick,
    selectedCategories: [...state.selectedCategories],
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function restoreProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw);
    state.meta = parsed.meta || {};
    state.tick = parsed.tick || 0;
    state.selectedCategories = new Set(parsed.selectedCategories || []);
  } catch (error) {
    state.meta = {};
    state.tick = 0;
    state.selectedCategories = new Set();
  }
}

function resetProgress() {
  state.meta = {};
  state.tick = 0;
  state.currentQuestion = null;
  state.currentOptions = [];
  state.answerLocked = false;
  state.selectedCategories = new Set(state.categories);
  localStorage.removeItem(STORAGE_KEY);
  render();
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isMastered(question) {
  const history = getMeta(question.id).history;
  return history.length >= 2 && history[history.length - 1] && history[history.length - 2];
}

function selectedQuestions() {
  return state.questions.filter((question) => state.selectedCategories.has(question.category));
}

function activeQuestions() {
  return selectedQuestions().filter((question) => !isMastered(question));
}

function ensureSelectedCategories() {
  const validCategories = new Set(state.categories);
  const kept = [...state.selectedCategories].filter((category) => validCategories.has(category));
  state.selectedCategories = new Set(kept.length ? kept : state.categories);
}

function categoryStats(category) {
  const questions = state.questions.filter((question) => question.category === category);
  const mastered = questions.filter((question) => isMastered(question)).length;
  return {
    total: questions.length,
    mastered,
  };
}

function calculateScore(question) {
  const meta = getMeta(question.id);
  const totalAttempts = meta.correctCount + meta.wrongCount;
  const recentDistance = Math.max(0, state.tick - meta.lastSeenTick);
  const recentCorrect = meta.history.slice(-2).filter(Boolean).length;
  const mastered = isMastered(question);

  const urgency = mastered ? 14 : 120 + (2 - recentCorrect) * 18;
  const freshness = Math.min(recentDistance, 8) * 3;
  const novelty = Math.max(0, 20 - totalAttempts * 2);
  const repeatPenalty = recentDistance <= 2 ? 60 : recentDistance <= 4 ? 22 : 0;

  return urgency + freshness + novelty - repeatPenalty;
}

function chooseNextQuestion() {
  const unfinished = activeQuestions();
  const selected = selectedQuestions();

  if (!selected.length || !unfinished.length) {
    state.currentQuestion = null;
    state.currentOptions = [];
    return;
  }

  let pool = [...unfinished];

  if (unfinished.length <= 6) {
    const mastered = selected
      .filter((question) => isMastered(question))
      .sort((left, right) => getMeta(left.id).lastSeenTick - getMeta(right.id).lastSeenTick)
      .slice(0, Math.min(6, selected.length));

    pool = [...unfinished, ...mastered];
  }

  const ranked = pool
    .map((question) => ({ question, score: calculateScore(question) }))
    .sort((left, right) => right.score - left.score);

  const shortlist = ranked.slice(0, Math.min(5, ranked.length));
  const chosen = shortlist[Math.floor(Math.random() * shortlist.length)].question;

  state.tick += 1;
  getMeta(chosen.id).lastSeenTick = state.tick;
  state.currentQuestion = chosen;
  state.currentOptions = shuffle(chosen.options);
  state.answerLocked = false;
  saveProgress();
}

function setFeedback(mode, question, selectedOption = null) {
  feedbackCard.hidden = false;
  feedbackCard.className = "feedback-card";

  if (mode === "preview") {
    feedbackCard.classList.add("is-preview");
    feedbackHeading.textContent = "Answer shown straightaway for this category";
    feedbackAnswer.textContent = `Correct answer: ${question.correctOption}`;
    feedbackBody.textContent = question.explaination;
    return;
  }

  if (mode === "correct") {
    feedbackCard.classList.add("is-correct");
    feedbackHeading.textContent = "Correct";
  } else {
    feedbackCard.classList.add("is-wrong");
    feedbackHeading.textContent = "Wrong";
  }

  feedbackAnswer.textContent = `Correct answer: ${question.correctOption}`;
  feedbackBody.textContent = question.explaination;

  if (selectedOption && mode === "wrong") {
    feedbackHeading.textContent = `Wrong: you chose "${selectedOption}"`;
  }
}

function clearFeedback() {
  feedbackCard.hidden = true;
  feedbackCard.className = "feedback-card";
  feedbackHeading.textContent = "";
  feedbackAnswer.textContent = "";
  feedbackBody.textContent = "";
}

function renderCodeSnippet(question) {
  if (!question.codeSnippet) {
    codeCard.hidden = true;
    codeTitle.textContent = "Source excerpt";
    codeLanguage.textContent = "text";
    codeSnippet.textContent = "";
    return;
  }

  codeCard.hidden = false;
  codeTitle.textContent = question.codeLabel || "Source excerpt";
  codeLanguage.textContent = question.codeLanguage || "text";
  codeSnippet.textContent = question.codeSnippet;
}

function updateSummary() {
  const selected = selectedQuestions();
  const total = selected.length;
  const mastered = selected.filter((question) => isMastered(question)).length;
  const active = total - mastered;

  loadedCount.textContent = String(total);
  masteredCount.textContent = String(mastered);
  activeCount.textContent = String(active);
  progressBar.style.width = total ? `${(mastered / total) * 100}%` : "0%";
  masteryLabel.textContent = `${mastered} of ${total} mastered in selected categories`;
}

function renderCategoryFilters() {
  categoryFilterGrid.innerHTML = "";

  state.categories.forEach((category) => {
    const stats = categoryStats(category);
    const selected = state.selectedCategories.has(category);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "category-toggle";
    if (selected) {
      button.classList.add("is-selected");
    }

    button.innerHTML = `
      <span class="category-toggle-name">${category}</span>
      <span class="category-toggle-meta">${stats.mastered}/${stats.total} mastered</span>
    `;

    button.addEventListener("click", () => {
      toggleCategory(category);
    });

    categoryFilterGrid.appendChild(button);
  });
}

function toggleCategory(category) {
  const isSelected = state.selectedCategories.has(category);

  if (isSelected && state.selectedCategories.size === 1) {
    return;
  }

  if (isSelected) {
    state.selectedCategories.delete(category);
  } else {
    state.selectedCategories.add(category);
  }

  if (state.currentQuestion && !state.selectedCategories.has(state.currentQuestion.category)) {
    state.currentQuestion = null;
    state.currentOptions = [];
    state.answerLocked = false;
  }

  saveProgress();
  render();
}

function lockOptions(selectedOption) {
  state.answerLocked = true;
  const question = state.currentQuestion;
  const meta = getMeta(question.id);
  const correct = selectedOption === question.correctOption;

  if (correct) {
    meta.correctCount += 1;
  } else {
    meta.wrongCount += 1;
  }

  meta.history.push(correct);
  if (meta.history.length > 8) {
    meta.history = meta.history.slice(-8);
  }

  document.querySelectorAll(".option-button").forEach((button) => {
    button.disabled = true;
    const value = button.dataset.option;

    if (value === question.correctOption) {
      button.classList.add("correct", "revealed");
    } else if (value === selectedOption && !correct) {
      button.classList.add("wrong");
    }
  });

  setFeedback(correct ? "correct" : "wrong", question, selectedOption);
  nextButton.hidden = false;
  saveProgress();
  updateSummary();
  renderCategoryFilters();
}

function renderQuestion() {
  const question = state.currentQuestion;
  const meta = getMeta(question.id);

  categoryPill.textContent = question.category;
  categoryPill.classList.toggle("is-selected", state.selectedCategories.has(question.category));
  categoryPill.title = "Click to toggle this category in the filter";
  sourcePill.textContent = question.sourceFile;
  correctTally.textContent = `Correct: ${meta.correctCount}`;
  wrongTally.textContent = `Wrong: ${meta.wrongCount}`;
  originText.textContent = question.origin;
  questionText.textContent = question.question;
  optionsGrid.innerHTML = "";
  nextButton.hidden = true;

  clearFeedback();
  renderCodeSnippet(question);

  if (question.category === "attacktree-stride-style") {
    setFeedback("preview", question);
  }

  state.currentOptions.forEach((option) => {
    const button = document.createElement("button");
    button.className = "option-button";
    button.type = "button";
    button.textContent = option;
    button.dataset.option = option;
    button.disabled = state.answerLocked;
    button.addEventListener("click", () => {
      if (state.answerLocked) {
        return;
      }
      lockOptions(option);
    });
    optionsGrid.appendChild(button);
  });
}

function render() {
  ensureSelectedCategories();
  renderCategoryFilters();
  updateSummary();

  loadingState.hidden = true;
  errorState.hidden = true;

  if (!state.questions.length) {
    loadingState.hidden = false;
    return;
  }

  if (!state.currentQuestion) {
    chooseNextQuestion();
  }

  if (!state.currentQuestion) {
    quizView.hidden = true;
    doneView.hidden = false;
    return;
  }

  doneView.hidden = true;
  quizView.hidden = false;
  renderQuestion();
}

async function loadQuestions() {
  const response = await fetch("/api/questions", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const payload = await response.json();
  state.questions = payload.questions || [];
  state.categories = payload.categories || [...new Set(state.questions.map((question) => question.category))];

  state.questions.forEach((question) => {
    getMeta(question.id);
  });

  ensureSelectedCategories();
}

nextButton.addEventListener("click", () => {
  state.currentQuestion = null;
  state.currentOptions = [];
  state.answerLocked = false;
  render();
});

restartButton.addEventListener("click", () => {
  resetProgress();
});

categoryPill.addEventListener("click", () => {
  if (!state.currentQuestion) {
    return;
  }
  toggleCategory(state.currentQuestion.category);
});

async function bootstrap() {
  restoreProgress();

  try {
    await loadQuestions();
    render();
  } catch (error) {
    loadingState.hidden = true;
    errorState.hidden = false;
    errorMessage.textContent = String(error);
  }
}

bootstrap();
