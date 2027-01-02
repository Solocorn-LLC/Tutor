'use client'

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useRouter, useParams, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  ChevronLeft,
  Brain,
  Clock,
  RotateCcw,
  CheckCircle2,
  XCircle,
  BookOpen,
  ArrowRight,
  Trophy,
  BarChart3,
} from 'lucide-react'

interface ReviewSession {
  id: string
  contentId: string
  contentTitle: string
  subject: string
  currentRetention: number
  recommendedMode: 'quick' | 'full' | 'quiz'
  estimatedTime: number
}

interface Flashcard {
  id: string
  front: string
  back: string
  difficulty: 'easy' | 'medium' | 'hard'
}

function ReviewPageInner() {
  const router = useRouter()
  const params = useParams()
  const searchParams = useSearchParams()
  const contentId = params.contentId as string
  const reviewId = searchParams.get('reviewId')

  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<ReviewSession | null>(null)
  const [mode, setMode] = useState<'select' | 'flashcard' | 'quiz' | 'complete'>('select')
  const [currentCardIndex, setCurrentCardIndex] = useState(0)
  const [showAnswer, setShowAnswer] = useState(false)
  const [results, setResults] = useState<{ easy: number; medium: number; hard: number }>({
    easy: 0,
    medium: 0,
    hard: 0,
  })
  const [flashcards, setFlashcards] = useState<Flashcard[]>([])

  useEffect(() => {
    fetchReviewSession()
  }, [contentId])

  const fetchReviewSession = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/student/reviews/session?contentId=${contentId}`)
      const data = await res.json()

      if (data.success) {
        setSession(data.data)
        setFlashcards(data.data.flashcards || generateMockFlashcards())
      } else {
        toast.error('Failed to load review session')
      }
    } catch (error) {
      console.error('Error fetching review session:', error)
      toast.error('Failed to load review session')
    } finally {
      setLoading(false)
    }
  }

  // Mock flashcards generator - in real app, fetch from API
  const generateMockFlashcards = (): Flashcard[] => [
    {
      id: '1',
      front: 'What is the primary function of mitochondria?',
      back: 'To produce ATP (energy) through cellular respiration',
      difficulty: 'medium',
    },
    {
      id: '2',
      front: 'Define photosynthesis',
      back: 'The process by which plants convert light energy into chemical energy (glucose)',
      difficulty: 'easy',
    },
    {
      id: '3',
      front: 'What is the difference between mitosis and meiosis?',
      back: 'Mitosis produces 2 identical daughter cells; Meiosis produces 4 genetically different cells',
      difficulty: 'hard',
    },
    {
      id: '4',
      front: 'Name the 4 nitrogenous bases in DNA',
      back: 'Adenine (A), Thymine (T), Guanine (G), Cytosine (C)',
      difficulty: 'easy',
    },
    {
      id: '5',
      front: 'What is natural selection?',
      back: 'The process where organisms better adapted to their environment tend to survive and reproduce more',
      difficulty: 'medium',
    },
  ]

  const handleStartReview = (selectedMode: 'quick' | 'full' | 'quiz') => {
    setMode(selectedMode === 'quiz' ? 'quiz' : 'flashcard')
  }

  const handleCardRating = (rating: 'easy' | 'medium' | 'hard') => {
    setResults(prev => ({ ...prev, [rating]: prev[rating] + 1 }))

    if (currentCardIndex < flashcards.length - 1) {
      setCurrentCardIndex(prev => prev + 1)
      setShowAnswer(false)
    } else {
      completeReview()
    }
  }

  const completeReview = async () => {
    try {
      // Calculate performance score
      const total = results.easy + results.medium + results.hard + 1 // +1 for current card
      const performance = Math.round(
        (results.easy * 100 + results.medium * 70 + results.hard * 40) / total
      )

      // Record review completion
      await fetch('/api/student/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId, performance }),
      })

      setMode('complete')
    } catch (error) {
      toast.error('Failed to save review progress')
    }
  }

  const getRetentionColor = (retention: number) => {
    if (retention >= 80) return 'text-green-700'
    if (retention >= 60) return 'text-yellow-700'
    if (retention >= 40) return 'text-orange-700'
    return 'text-red-600'
  }

  const getRetentionBg = (retention: number) => {
    if (retention >= 80) return 'bg-green-50 border-green-200'
    if (retention >= 60) return 'bg-yellow-50 border-yellow-200'
    if (retention >= 40) return 'bg-orange-50 border-orange-200'
    return 'bg-red-50 border-red-200'
  }

  if (loading) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="border-primary-500 mx-auto h-8 w-8 animate-spin rounded-full border-b-2"></div>
          <p className="text-muted-foreground mt-2">Loading review session...</p>
        </div>
      </div>
    )
  }

  // Mode Selection Screen
  if (mode === 'select') {
    return (
      <div className="bg-background min-h-screen">
        <div className="mx-auto max-w-4xl p-6">
          {/* Header */}
          <div className="mb-6 flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => router.push('/student/dashboard')}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold">Review Session</h1>
              <p className="text-muted-foreground">{session?.contentTitle || 'Content Review'}</p>
            </div>
          </div>

          {/* Retention Status */}
          <Card className={cn('mb-6 border-2', getRetentionBg(session?.currentRetention || 50))}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-muted-foreground text-sm">Current Retention</p>
                  <p
                    className={cn(
                      'text-3xl font-bold',
                      getRetentionColor(session?.currentRetention || 50)
                    )}
                  >
                    {session?.currentRetention || 0}%
                  </p>
                </div>
                <div className="rounded-full bg-white p-4">
                  <Brain
                    className={cn('h-8 w-8', getRetentionColor(session?.currentRetention || 50))}
                  />
                </div>
              </div>
              <Progress value={session?.currentRetention || 0} className="mt-4 h-2" />
              <p className="text-muted-foreground mt-2 text-sm">
                {session?.currentRetention && session.currentRetention >= 60
                  ? 'Your memory of this content is stable. A quick review will keep it fresh.'
                  : 'This content needs attention. We recommend a thorough review.'}
              </p>
            </CardContent>
          </Card>

          {/* Review Mode Selection */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card
              className="hover:border-primary-300 cursor-pointer transition-colors"
              onClick={() => handleStartReview('quick')}
            >
              <CardContent className="pt-6">
                <div className="bg-primary-50 mb-4 w-fit rounded-full p-3">
                  <Clock className="text-primary-500 h-6 w-6" />
                </div>
                <h3 className="mb-2 text-lg font-semibold">Quick Review</h3>
                <p className="text-muted-foreground mb-4 text-sm">
                  5-minute rapid flashcard session
                </p>
                <Badge variant="outline">5 min</Badge>
              </CardContent>
            </Card>

            <Card
              className="cursor-pointer transition-colors hover:border-purple-300"
              onClick={() => handleStartReview('full')}
            >
              <CardContent className="pt-6">
                <div className="mb-4 w-fit rounded-full bg-purple-50 p-3">
                  <BookOpen className="h-6 w-6 text-purple-600" />
                </div>
                <h3 className="mb-2 text-lg font-semibold">Full Review</h3>
                <p className="text-muted-foreground mb-4 text-sm">
                  Complete content recap with examples
                </p>
                <Badge variant="outline">15-20 min</Badge>
              </CardContent>
            </Card>

            <Card
              className="cursor-pointer transition-colors hover:border-green-300"
              onClick={() => handleStartReview('quiz')}
            >
              <CardContent className="pt-6">
                <div className="mb-4 w-fit rounded-full bg-green-50 p-3">
                  <BarChart3 className="h-6 w-6 text-green-700" />
                </div>
                <h3 className="mb-2 text-lg font-semibold">Practice Quiz</h3>
                <p className="text-muted-foreground mb-4 text-sm">
                  Test your knowledge with questions
                </p>
                <Badge variant="outline">10-15 min</Badge>
              </CardContent>
            </Card>
          </div>

          {/* Back to Content */}
          <div className="mt-8 text-center">
            <Button variant="outline" onClick={() => router.push(`/student/content/${contentId}`)}>
              <BookOpen className="mr-2 h-4 w-4" />
              Back to Content
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // Flashcard Mode
  if (mode === 'flashcard') {
    const currentCard = flashcards[currentCardIndex]
    const progress = ((currentCardIndex + 1) / flashcards.length) * 100

    return (
      <div className="bg-background min-h-screen">
        <div className="mx-auto max-w-2xl p-6">
          {/* Header */}
          <div className="mb-6 flex items-center justify-between">
            <Button variant="ghost" onClick={() => setMode('select')}>
              <ChevronLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-sm">
                Card {currentCardIndex + 1} of {flashcards.length}
              </span>
            </div>
          </div>

          {/* Progress */}
          <Progress value={progress} className="mb-6 h-2" />

          {/* Flashcard */}
          <Card className="flex min-h-[300px] flex-col">
            <CardContent className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              {!showAnswer ? (
                <>
                  <Badge variant="outline" className="mb-4">
                    {currentCard.difficulty === 'easy'
                      ? 'Basic'
                      : currentCard.difficulty === 'medium'
                        ? 'Intermediate'
                        : 'Advanced'}
                  </Badge>
                  <h3 className="mb-4 text-xl font-medium">{currentCard.front}</h3>
                  <Button onClick={() => setShowAnswer(true)} className="mt-4">
                    Show Answer
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-foreground mb-6 text-lg">{currentCard.back}</p>
                  <div className="w-full">
                    <p className="text-muted-foreground mb-3 text-sm">
                      How well did you know this?
                    </p>
                    <div className="grid grid-cols-3 gap-3">
                      <Button
                        variant="outline"
                        className="border-red-200 hover:bg-red-50"
                        onClick={() => handleCardRating('hard')}
                      >
                        <XCircle className="mr-2 h-4 w-4 text-red-500" />
                        Hard
                      </Button>
                      <Button
                        variant="outline"
                        className="border-yellow-200 hover:bg-yellow-50"
                        onClick={() => handleCardRating('medium')}
                      >
                        <RotateCcw className="mr-2 h-4 w-4 text-yellow-500" />
                        Medium
                      </Button>
                      <Button
                        variant="outline"
                        className="border-green-200 hover:bg-green-50"
                        onClick={() => handleCardRating('easy')}
                      >
                        <CheckCircle2 className="mr-2 h-4 w-4 text-green-500" />
                        Easy
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Skip Option */}
          <div className="mt-4 text-center">
            <Button variant="ghost" size="sm" onClick={() => handleCardRating('medium')}>
              Skip this card
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // Completion Screen
  if (mode === 'complete') {
    const totalCards = flashcards.length
    const correct = results.easy + results.medium
    const accuracy = Math.round((correct / totalCards) * 100)

    return (
      <div className="bg-background flex min-h-screen items-center justify-center">
        <div className="mx-auto w-full max-w-md p-6">
          <Card className="text-center">
            <CardContent className="pb-8 pt-8">
              <div className="mx-auto mb-4 w-fit rounded-full bg-green-50 p-4">
                <Trophy className="h-12 w-12 text-green-700" />
              </div>
              <h2 className="mb-2 text-2xl font-bold">Review Complete!</h2>
              <p className="text-muted-foreground mb-6">
                Great job! You've strengthened your memory of this content.
              </p>

              <div className="mb-6 grid grid-cols-3 gap-4">
                <div className="bg-background rounded-lg p-3">
                  <p className="text-2xl font-bold text-green-700">{results.easy}</p>
                  <p className="text-muted-foreground text-xs">Easy</p>
                </div>
                <div className="bg-background rounded-lg p-3">
                  <p className="text-2xl font-bold text-yellow-700">{results.medium}</p>
                  <p className="text-muted-foreground text-xs">Medium</p>
                </div>
                <div className="bg-background rounded-lg p-3">
                  <p className="text-2xl font-bold text-red-600">{results.hard}</p>
                  <p className="text-muted-foreground text-xs">Hard</p>
                </div>
              </div>

              <div className="bg-primary-50 mb-6 rounded-lg p-4">
                <p className="text-primary-600 text-sm">
                  Your next review for this content is scheduled in{' '}
                  {session?.currentRetention && session.currentRetention > 80 ? '7 days' : '3 days'}
                </p>
              </div>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => router.push('/student/dashboard')}
                >
                  Dashboard
                </Button>
                <Button className="flex-1" onClick={() => router.push('/student/scores')}>
                  View Scores
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return null
}

export default function ReviewPage() {
  return (
    <Suspense fallback={null}>
      <ReviewPageInner />
    </Suspense>
  )
}
