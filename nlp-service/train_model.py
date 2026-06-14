import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.svm import LinearSVC
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, classification_report
from sklearn.calibration import CalibratedClassifierCV
from sklearn.utils.class_weight import compute_class_weight
import pickle
import spacy
import numpy as np
import re

nlp = spacy.load("en_core_web_sm")

# ── Step 1: Load dataset ──────────────────────────────
print("Loading dataset...")
df = pd.read_csv("data/Resume.csv")
print(f"Total resumes: {len(df)}")
print(f"Categories: {df['Category'].nunique()}")
print(df['Category'].value_counts())

# ── Step 2: Better text cleaning ─────────────────────
def clean_text(text):
    # Remove URLs
    text = re.sub(r'http\S+|www\S+', '', text)
    # Remove emails
    text = re.sub(r'\S+@\S+', '', text)
    # Remove special characters but keep spaces
    text = re.sub(r'[^a-zA-Z\s]', ' ', text)
    # Remove extra spaces
    text = re.sub(r'\s+', ' ', text).strip()
    
    # spaCy lemmatisation + stop word removal
    doc = nlp(text.lower())
    tokens = [
        token.lemma_
        for token in doc
        if not token.is_stop
        and not token.is_punct
        and not token.is_space
        and len(token.text) > 2  # skip very short words
    ]
    return " ".join(tokens)

print("\nCleaning resumes... (this takes a few minutes)")
df['cleaned'] = df['Resume_str'].apply(clean_text)
print("Cleaning done!")

# ── Step 3: Better TF-IDF ────────────────────────────
print("\nVectorizing text...")
vectorizer = TfidfVectorizer(
    max_features=5000,        # more features than before (was 3000)
    ngram_range=(1, 2),       # unigrams AND bigrams
    sublinear_tf=True,        # better for text classification
    min_df=2,                 # ignore very rare words
    max_df=0.95               # ignore very common words
)
X = vectorizer.fit_transform(df['cleaned'])
y = df['Category']

# ── Step 4: Train/Test Split ──────────────────────────
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42, stratify=y  # stratify keeps class balance
)
print(f"Training samples: {len(y_train)}")
print(f"Testing samples:  {len(y_test)}")

# ── Step 5: Handle class imbalance ───────────────────
print("\nComputing class weights...")
classes = np.unique(y_train)
weights = compute_class_weight(
    class_weight='balanced',
    classes=classes,
    y=y_train
)
class_weight_dict = dict(zip(classes, weights))

# ── Step 6: Train LinearSVC (faster + more accurate) ─
print("\nTraining LinearSVC model...")
base_model = LinearSVC(
    class_weight='balanced',  # handles imbalanced classes
    max_iter=2000,
    C=1.0
)

# Wrap with CalibratedClassifierCV to get probabilities
model = CalibratedClassifierCV(base_model, cv=5)
model.fit(X_train, y_train)
print("Training complete!")

# ── Step 7: Evaluate ──────────────────────────────────
y_pred = model.predict(X_test)
accuracy = accuracy_score(y_test, y_pred)
print(f"\n✅ Accuracy: {accuracy * 100:.2f}%")
print("\nClassification Report:")
print(classification_report(y_test, y_pred, zero_division=0))

# ── Step 8: Save model ────────────────────────────────
print("\nSaving model...")
with open("model.pkl", "wb") as f:
    pickle.dump(model, f)
with open("vectorizer.pkl", "wb") as f:
    pickle.dump(vectorizer, f)
print("✅ model.pkl and vectorizer.pkl saved!")
print(f"\n🎯 Final Accuracy: {accuracy * 100:.2f}%")