import React, { useState } from "react";
import Header from "./components/Header.jsx";
import PasteScreen from "./components/PasteScreen.jsx";
import ReviewScreen from "./components/ReviewScreen.jsx";
import ClarifyScreen from "./components/ClarifyScreen.jsx";
import BriefScreen from "./components/BriefScreen.jsx";
import ProposalScreen from "./components/ProposalScreen.jsx";
import {
  analyzeRequest,
  generateProposal,
  recalculateReadiness,
} from "./api/client.js";

export default function App() {
  const [role, setRole] = useState("freelancer"); // "freelancer" | "client"
  const [currentStep, setCurrentStep] = useState(1);
  const [maxUnlockedStep, setMaxUnlockedStep] = useState(1);
  const [briefConfirmed, setBriefConfirmed] = useState(false);

  const [requestText, setRequestText] = useState("");
  const [analysis, setAnalysis] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState("");

  // Clarify & Brief state (strictly separate from original request Confirmed items)
  const [answersByQuestionId, setAnswersByQuestionId] = useState({});
  const [keywordAdditions, setKeywordAdditions] = useState([]);
  const [briefEdits, setBriefEdits] = useState({});
  const [checklistChecked, setChecklistChecked] = useState({});
  const [isUpdatingBrief, setIsUpdatingBrief] = useState(false);

  // Proposal state
  const [proposalTemplate, setProposalTemplate] = useState("formal_sow");
  const [proposalData, setProposalData] = useState(null);
  const [proposalText, setProposalText] = useState("");
  const [isGeneratingProposal, setIsGeneratingProposal] = useState(false);
  const [proposalError, setProposalError] = useState("");

  const userAdditions = [
    ...Object.entries(answersByQuestionId).map(([qId, val]) => ({
      id: `ans-${qId}`,
      questionId: qId,
      decisionId: val.decisionId,
      topic: val.topic,
      answer: val.answer,
      status: val.status,
      isVague: val.isVague,
    })),
    ...keywordAdditions,
  ];

  const handleStartOver = () => {
    setCurrentStep(1);
    setMaxUnlockedStep(1);
    setBriefConfirmed(false);
    setRequestText("");
    setAnalysis(null);
    setAnalyzeError("");
    setAnswersByQuestionId({});
    setKeywordAdditions([]);
    setBriefEdits({});
    setChecklistChecked({});
    setProposalTemplate("formal_sow");
    setProposalData(null);
    setProposalText("");
    setProposalError("");
  };

  const handleRoleChange = async (newRole) => {
    if (newRole === role) return;
    setRole(newRole);

    // Role toggle NEVER changes extracted labels, quotes, or verification checks.
    // Only refresh proposal tone if user is currently on Step 5.
    if (currentStep === 5 && analysis && briefConfirmed) {
      await fetchProposal(newRole, proposalTemplate);
    }
  };

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    setAnalyzeError("");
    try {
      const result = await analyzeRequest({ requestText, role });
      setAnalysis(result);
      setAnswersByQuestionId({});
      setKeywordAdditions([]);
      setBriefEdits({});
      setChecklistChecked({});
      setBriefConfirmed(false);
      setProposalData(null);
      setProposalText("");
      setCurrentStep(2);
      setMaxUnlockedStep(4);
    } catch (err) {
      setAnalyzeError(err.message || "Could not analyze request. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleReclassifyConfirmed = (itemId, action) => {
    if (!analysis) return;
    const target = analysis.confirmed.find((c) => c.id === itemId);
    if (!target) return;

    const nextConfirmed = analysis.confirmed.filter((c) => c.id !== itemId);
    let nextUnclear = analysis.unclear || [];
    let nextVague = analysis.vagueTerms || [];

    if (action === "Unclear") {
      nextUnclear = [...nextUnclear, { ...target, status: "Unclear" }];
      nextVague = [
        ...nextVague,
        {
          id: `vague-reclass-${itemId}`,
          term: target.quote,
          quote: target.quote,
          startIndex: target.startIndex,
          endIndex: target.endIndex,
          reason: "Reclassified by user for clarification.",
        },
      ];
    }

    setAnalysis({
      ...analysis,
      confirmed: nextConfirmed,
      unclear: nextUnclear,
      vagueTerms: nextVague,
    });
  };

  const handleResolveNeedsReview = (itemId, action) => {
    if (!analysis) return;
    const target = analysis.needsReview.find((n) => n.id === itemId);
    if (!target) return;

    const remainingReview = analysis.needsReview.filter((n) => n.id !== itemId);
    if (action === "attach_closest" && target.closestSnippet) {
      const promoted = {
        ...target,
        quote: target.closestSnippet,
        startIndex: target.closestStartIndex,
        endIndex: target.closestEndIndex,
        status: "Confirmed",
        verified: true,
      };
      setAnalysis({
        ...analysis,
        needsReview: remainingReview,
        confirmed: [...analysis.confirmed, promoted],
      });
    } else {
      setAnalysis({
        ...analysis,
        needsReview: remainingReview,
      });
    }
  };

  const handleSaveAnswer = (questionObj, payload) => {
    setAnswersByQuestionId((prev) => {
      if (!payload) {
        const next = { ...prev };
        delete next[questionObj.id];
        return next;
      }
      return {
        ...prev,
        [questionObj.id]: {
          ...payload,
          decisionId: questionObj.decisionId,
          topic: questionObj.topic || questionObj.question,
        },
      };
    });
  };

  const handleUpdateBrief = async () => {
    if (!analysis) return;
    setIsUpdatingBrief(true);
    try {
      const recalc = await recalculateReadiness({
        requestText,
        confirmedItems: analysis.confirmed,
        unclearItems: analysis.unclear,
        conflicts: analysis.conflicts,
        userAdditions,
      });
      setAnalysis((prev) => ({
        ...prev,
        mandatoryChecklist: recalc.mandatoryChecklist,
        missing: recalc.missing,
        readinessScore: recalc.readinessScore,
        scoreBreakdown: recalc.scoreBreakdown,
      }));
    } catch {
      // Keep existing scores if offline
    } finally {
      setIsUpdatingBrief(false);
      setCurrentStep(4);
      setMaxUnlockedStep((m) => Math.max(m, 4));
    }
  };

  const fetchProposal = async (targetRole = role, targetTemplate = proposalTemplate) => {
    if (!analysis) return;
    setIsGeneratingProposal(true);
    setProposalError("");
    try {
      const effectiveConfirmed = analysis.confirmed.map((c) => ({
        ...c,
        summary: briefEdits[c.id] || c.summary,
      }));
      const res = await generateProposal({
        confirmedItems: effectiveConfirmed,
        userAdditions,
        checklist: analysis.mandatoryChecklist,
        vagueTerms: analysis.vagueTerms || [],
        questions: analysis.questions || [],
        role: targetRole,
        template: targetTemplate,
      });
      setProposalData(res);
      setProposalText(res.proposalText || "");
    } catch (err) {
      setProposalError(err.message || "Failed to generate proposal.");
    } finally {
      setIsGeneratingProposal(false);
    }
  };

  const handleConfirmBrief = async () => {
    setBriefConfirmed(true);
    setMaxUnlockedStep(5);
    setCurrentStep(5);
    await fetchProposal(role, proposalTemplate);
  };

  const handleSelectProposalTemplate = async (nextTemplate) => {
    if (nextTemplate === proposalTemplate) return;
    setProposalTemplate(nextTemplate);
    await fetchProposal(role, nextTemplate);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      <Header
        currentStep={currentStep}
        maxUnlockedStep={maxUnlockedStep}
        briefConfirmed={briefConfirmed}
        onSelectStep={setCurrentStep}
        role={role}
        onChangeRole={handleRoleChange}
        onStartOver={handleStartOver}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {currentStep === 1 && (
          <PasteScreen
            requestText={requestText}
            onChangeText={setRequestText}
            onAnalyze={handleAnalyze}
            isLoading={isAnalyzing}
            error={analyzeError}
            role={role}
          />
        )}

        {currentStep === 2 && analysis && (
          <ReviewScreen
            requestText={requestText}
            analysis={analysis}
            onReclassifyConfirmed={handleReclassifyConfirmed}
            onResolveNeedsReview={handleResolveNeedsReview}
            onProceedToClarify={() => setCurrentStep(3)}
            onSkipToBrief={handleUpdateBrief}
            onRetryWithAi={handleAnalyze}
            isRetrying={isAnalyzing}
          />
        )}

        {currentStep === 3 && analysis && (
          <ClarifyScreen
            questions={analysis.questions}
            answersByQuestionId={answersByQuestionId}
            onSaveAnswer={handleSaveAnswer}
            onUpdateBrief={handleUpdateBrief}
            role={role}
            isUpdating={isUpdatingBrief}
          />
        )}

        {currentStep === 4 && analysis && (
          <BriefScreen
            analysis={analysis}
            briefEdits={briefEdits}
            onEditConfirmedRow={(id, text) =>
              setBriefEdits((prev) => ({ ...prev, [id]: text }))
            }
            userAdditions={userAdditions}
            onAddKeywordClarification={(kwItem) =>
              setKeywordAdditions((prev) => [...prev, kwItem])
            }
            checklistChecked={checklistChecked}
            onToggleChecklistItem={(id) =>
              setChecklistChecked((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            onConfirmBrief={handleConfirmBrief}
            role={role}
          />
        )}

        {currentStep === 5 && analysis && briefConfirmed && (
          <ProposalScreen
            proposalData={proposalData}
            proposalText={proposalText}
            onChangeProposalText={setProposalText}
            selectedTemplate={proposalTemplate}
            onSelectTemplate={handleSelectProposalTemplate}
            isLoading={isGeneratingProposal}
            error={proposalError}
            role={role}
            isBasicMode={analysis.isBasicMode}
            confirmedItems={analysis.confirmed.map((c) => ({
              ...c,
              summary: briefEdits[c.id] || c.summary,
            }))}
            userAdditions={userAdditions}
          />
        )}
      </main>
    </div>
  );
}
