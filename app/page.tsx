'use client'

import React, { useState, useEffect } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import {
  FiHome, FiEdit3, FiBarChart2, FiSettings, FiPlus, FiCalendar,
  FiStar, FiTrendingUp, FiEye, FiMessageCircle, FiAward, FiCheck,
  FiClock, FiChevronDown, FiChevronUp, FiTrash2,
  FiActivity, FiTarget, FiSun, FiDroplet, FiZap
} from 'react-icons/fi'
import { LineChart, Line, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, Area, AreaChart } from 'recharts'
import { format, addDays, differenceInDays, parseISO } from 'date-fns'

// ---- TYPES ----
interface ScheduleDay {
  date: string
  day_number: number
  is_dose_day: boolean
  note: string
}

interface RatingQuestion {
  id: string
  question: string
  low_anchor: string
  high_anchor: string
}

interface CycleData {
  protocol: string
  intention: string
  schedule: ScheduleDay[]
  rating_questions: RatingQuestion[]
  dose_amount: number
  start_date: string
  cycle_summary: string
  total_days: number
  total_dose_days: number
}

interface JournalEntry {
  date: string
  cycle_day: number
  journal_text: string
  ratings: Record<string, number>
  prompts_used: string[]
}

interface SettingsData {
  reminder_time: string
  notification_enabled: boolean
}

interface JournalPrompt {
  id: string
  prompt_text: string
  category: string
}

interface Theme {
  theme: string
  frequency: number
  description: string
}

interface RatingTrend {
  question_id: string
  question: string
  trend_direction: string
  average_score: number
  scores_over_time: { date: string; score: number }[]
}

interface Observation {
  type: string
  title: string
  detail: string
}

// ---- CONSTANTS ----
const SCHEDULE_AGENT_ID = '699b3bf2df8f62ad9cdc2dd0'
const JOURNAL_AGENT_ID = '699b3c01952ac769d7566f9a'
const PATTERN_AGENT_ID = '699b3c14df8f62ad9cdc2dd2'

const AGENTS = [
  { id: SCHEDULE_AGENT_ID, name: 'Schedule & Intention Agent', purpose: 'Generates dosing calendar and rating questions' },
  { id: JOURNAL_AGENT_ID, name: 'Journal Guide Agent', purpose: 'Creates contextual journaling prompts' },
  { id: PATTERN_AGENT_ID, name: 'Pattern Analyst Agent', purpose: 'Analyzes trends and insights from entries' },
]

const SAMPLE_CYCLE: CycleData = {
  protocol: 'Fadiman',
  intention: 'Enhance creative thinking and reduce anxiety in social situations',
  schedule: Array.from({ length: 30 }, (_, i) => ({
    date: format(addDays(new Date(), i - 7), 'yyyy-MM-dd'),
    day_number: i + 1,
    is_dose_day: i % 3 === 0,
    note: i % 3 === 0 ? 'Dose day' : 'Rest day',
  })),
  rating_questions: [
    { id: 'q1', question: 'How creative do you feel today?', low_anchor: 'Not at all', high_anchor: 'Extremely' },
    { id: 'q2', question: 'How is your anxiety level?', low_anchor: 'Very anxious', high_anchor: 'Very calm' },
    { id: 'q3', question: 'Overall mood rating', low_anchor: 'Low', high_anchor: 'Excellent' },
    { id: 'q4', question: 'Energy level', low_anchor: 'Exhausted', high_anchor: 'Energized' },
  ],
  dose_amount: 0.1,
  start_date: format(addDays(new Date(), -7), 'yyyy-MM-dd'),
  cycle_summary: 'Fadiman protocol: 1 day on, 2 days off. Focus on enhancing creativity and reducing social anxiety over 30 days.',
  total_days: 30,
  total_dose_days: 10,
}

const SAMPLE_ENTRIES: JournalEntry[] = [
  {
    date: format(addDays(new Date(), -7), 'yyyy-MM-dd'),
    cycle_day: 1,
    journal_text: 'First dose day. Feeling a subtle shift in perception. Colors seem brighter, more present in the moment.',
    ratings: { q1: 7, q2: 6, q3: 7, q4: 8 },
    prompts_used: ['p1'],
  },
  {
    date: format(addDays(new Date(), -4), 'yyyy-MM-dd'),
    cycle_day: 4,
    journal_text: 'Second dose day. Noticed increased flow state while working. Conversations felt easier and more natural.',
    ratings: { q1: 8, q2: 7, q3: 8, q4: 7 },
    prompts_used: ['p2'],
  },
  {
    date: format(addDays(new Date(), -1), 'yyyy-MM-dd'),
    cycle_day: 7,
    journal_text: 'Third dose day. Deep sense of calm today. Spent time outdoors and felt deeply connected to nature.',
    ratings: { q1: 9, q2: 8, q3: 9, q4: 8 },
    prompts_used: ['p3'],
  },
]

// ---- HELPERS ----

function safeParseResult(result: any): any {
  if (!result) return null
  const raw = result?.response?.result
  if (!raw) return null
  if (typeof raw === 'string') {
    try { return JSON.parse(raw) } catch { return raw }
  }
  return raw
}

function getFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const item = localStorage.getItem(key)
    if (!item) return fallback
    return JSON.parse(item)
  } catch { return fallback }
}

function setToStorage(key: string, value: any): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* ignore */ }
}

function getTodayScheduleDay(cycle: CycleData | null): ScheduleDay | null {
  if (!cycle) return null
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const schedule = Array.isArray(cycle?.schedule) ? cycle.schedule : []
  return schedule.find(d => d.date === todayStr) ?? null
}

function getDaysUntilNextDose(cycle: CycleData | null): number {
  if (!cycle) return -1
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const schedule = Array.isArray(cycle?.schedule) ? cycle.schedule : []
  const futureDoses = schedule.filter(d => d.is_dose_day && d.date > todayStr)
  if (futureDoses.length === 0) return -1
  return differenceInDays(parseISO(futureDoses[0].date), new Date()) + 1
}

function getCurrentDay(cycle: CycleData | null): number {
  if (!cycle?.start_date) return 0
  try {
    const start = parseISO(cycle.start_date)
    return differenceInDays(new Date(), start) + 1
  } catch { return 0 }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part)
}

// ---- ERROR BOUNDARY ----

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm">Try again</button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---- PROGRESS RING ----

function ProgressRing({ progress, size = 80, stroke = 6 }: { progress: number; size?: number; stroke?: number }) {
  const radius = (size - stroke) / 2
  const circumference = radius * 2 * Math.PI
  const offset = circumference - (Math.min(Math.max(progress, 0), 100) / 100) * circumference
  return (
    <svg width={size} height={size} className="transform -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={radius} stroke="hsl(150 22% 15%)" strokeWidth={stroke} fill="none" />
      <circle cx={size / 2} cy={size / 2} r={radius} stroke="hsl(142 60% 35%)" strokeWidth={stroke} fill="none" strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round" className="transition-all duration-700" />
    </svg>
  )
}

// ---- LOADING SKELETON ----

function LoadingSkeleton({ message }: { message: string }) {
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <div className="h-5 w-5 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: 'hsl(142 60% 35%)', borderTopColor: 'transparent' }} />
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      <Skeleton className="h-20 w-full bg-muted" />
      <Skeleton className="h-12 w-3/4 bg-muted" />
      <Skeleton className="h-12 w-1/2 bg-muted" />
    </div>
  )
}

// ---- HOME SCREEN ----

function HomeScreen({
  cycle,
  entries,
  onNewCycle,
  onGoToJournal,
  sampleMode,
}: {
  cycle: CycleData | null
  entries: JournalEntry[]
  onNewCycle: () => void
  onGoToJournal: () => void
  sampleMode: boolean
}) {
  const activeCycle = sampleMode ? SAMPLE_CYCLE : cycle
  const activeEntries = sampleMode ? SAMPLE_ENTRIES : entries

  if (!activeCycle) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
        <div className="w-20 h-20 rounded-full flex items-center justify-center mb-6" style={{ background: 'hsl(142 60% 35% / 0.15)' }}>
          <FiDroplet className="w-10 h-10" style={{ color: 'hsl(142 60% 35%)' }} />
        </div>
        <h2 className="text-2xl font-semibold mb-2 text-center">MicroDose Tracker</h2>
        <p className="text-muted-foreground text-center mb-8 max-w-sm leading-relaxed">Track your microdosing protocol, journal your experiences, and discover patterns in your journey.</p>
        <Button onClick={onNewCycle} className="gap-2 px-6 py-3 text-base" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>
          <FiPlus className="w-5 h-5" /> Start Your First Cycle
        </Button>
      </div>
    )
  }

  const currentDay = getCurrentDay(activeCycle)
  const totalDays = activeCycle?.total_days ?? 30
  const progress = Math.min((currentDay / totalDays) * 100, 100)
  const todayDay = getTodayScheduleDay(activeCycle)
  const daysUntilDose = getDaysUntilNextDose(activeCycle)
  const schedule = Array.isArray(activeCycle?.schedule) ? activeCycle.schedule : []

  const todayIdx = schedule.findIndex(d => d.date === format(new Date(), 'yyyy-MM-dd'))
  const weekStart = Math.max(0, todayIdx - 3)
  const weekSlice = schedule.slice(weekStart, weekStart + 7)

  // Build sparkline data from last 7 entries
  const sparklineData = activeEntries.slice(-7).map(entry => {
    const ratingValues = Object.values(entry?.ratings ?? {})
    const avg = ratingValues.length > 0 ? ratingValues.reduce((a, b) => a + b, 0) / ratingValues.length : 0
    return { day: entry.cycle_day, avg: Math.round(avg * 10) / 10 }
  })

  return (
    <ScrollArea className="h-[calc(100vh-80px)]">
      <div className="p-4 pb-6 space-y-5">
        {/* Cycle Summary */}
        <Card className="border-0 backdrop-blur-sm" style={{ background: 'hsl(150 30% 6% / 0.85)', borderColor: 'hsl(150 22% 15%)' }}>
          <CardContent className="p-5">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <Badge variant="outline" className="text-xs font-medium" style={{ borderColor: 'hsl(142 60% 35%)', color: 'hsl(142 60% 35%)' }}>
                    {activeCycle.protocol}
                  </Badge>
                  <Badge variant="outline" className="text-xs" style={{ borderColor: 'hsl(150 22% 15%)', color: 'hsl(120 12% 60%)' }}>
                    {activeCycle.dose_amount}mg
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground line-clamp-2 mb-1">{activeCycle.intention}</p>
                <p className="text-xs text-muted-foreground">Day {currentDay} of {totalDays} | {activeCycle?.total_dose_days ?? 0} dose days</p>
              </div>
              <div className="relative flex items-center justify-center ml-3">
                <ProgressRing progress={progress} size={72} stroke={5} />
                <span className="absolute text-xs font-semibold">{Math.round(progress)}%</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Week Calendar Strip */}
        <div>
          <h3 className="text-sm font-medium mb-3 flex items-center gap-2"><FiCalendar className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> This Week</h3>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {weekSlice.map((day) => {
              const dateObj = parseISO(day.date)
              const isCurrentDay = day.date === format(new Date(), 'yyyy-MM-dd')
              return (
                <div key={day.date} className="flex flex-col items-center min-w-[52px] rounded-xl p-2 transition-all" style={{ background: isCurrentDay ? 'hsl(142 60% 35% / 0.15)' : 'hsl(150 30% 6% / 0.5)', border: isCurrentDay ? '1px solid hsl(142 60% 35% / 0.4)' : '1px solid hsl(150 22% 15% / 0.5)' }}>
                  <span className="text-[10px] text-muted-foreground uppercase">{format(dateObj, 'EEE')}</span>
                  <span className={`text-sm font-medium mt-0.5 ${isCurrentDay ? '' : ''}`} style={isCurrentDay ? { color: 'hsl(142 60% 35%)' } : {}}>{format(dateObj, 'd')}</span>
                  {day.is_dose_day && (
                    <div className="w-2 h-2 rounded-full mt-1" style={{ background: 'hsl(142 60% 35%)' }} />
                  )}
                  {!day.is_dose_day && <div className="w-2 h-2 mt-1" />}
                </div>
              )
            })}
          </div>
        </div>

        {/* Today Action Card */}
        <Card className="border-0 overflow-hidden" style={{ background: todayDay?.is_dose_day ? 'hsl(142 60% 35% / 0.1)' : 'hsl(150 30% 6% / 0.85)', border: todayDay?.is_dose_day ? '1px solid hsl(142 60% 35% / 0.3)' : '1px solid hsl(150 22% 15%)' }}>
          <CardContent className="p-5">
            {todayDay?.is_dose_day ? (
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <FiZap className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} />
                    <span className="font-medium text-sm">Dose Day</span>
                  </div>
                  <p className="text-xs text-muted-foreground">Day {todayDay.day_number} - {todayDay.note ?? 'Record your experience'}</p>
                </div>
                <Button size="sm" onClick={onGoToJournal} className="gap-1" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>
                  <FiEdit3 className="w-3.5 h-3.5" /> Journal
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <FiSun className="w-4 h-4 text-muted-foreground" />
                    <span className="font-medium text-sm">Rest Day</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {daysUntilDose > 0 ? `Next dose in ${daysUntilDose} day${daysUntilDose > 1 ? 's' : ''}` : 'Cycle complete'}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={onGoToJournal} className="gap-1 text-xs border-border">
                  <FiEdit3 className="w-3.5 h-3.5" /> Journal Anyway
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Mini Trend Chart */}
        {sparklineData.length > 1 && (
          <Card className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
            <CardContent className="p-4">
              <h3 className="text-sm font-medium mb-3 flex items-center gap-2">
                <FiTrendingUp className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Rating Trend
              </h3>
              <div className="h-[100px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sparklineData}>
                    <defs>
                      <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(142 60% 35%)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(142 60% 35%)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(120 12% 60%)' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 10]} hide />
                    <Area type="monotone" dataKey="avg" stroke="hsl(142 60% 35%)" fill="url(#sparkGrad)" strokeWidth={2} dot={{ r: 3, fill: 'hsl(142 60% 35%)' }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        )}

        {/* New Cycle Button */}
        <Button onClick={onNewCycle} variant="outline" className="w-full gap-2 border-border">
          <FiPlus className="w-4 h-4" /> New Cycle
        </Button>
      </div>
    </ScrollArea>
  )
}

// ---- PROTOCOL SETUP SCREEN ----

function ProtocolSetup({
  open,
  onClose,
  onCycleCreated,
  activeAgentId,
  setActiveAgentId,
}: {
  open: boolean
  onClose: () => void
  onCycleCreated: (cycle: CycleData) => void
  activeAgentId: string | null
  setActiveAgentId: (id: string | null) => void
}) {
  const [protocol, setProtocol] = useState('Fadiman')
  const [doseAmount, setDoseAmount] = useState('0.1')
  const [intention, setIntention] = useState('')
  const [cycleLength, setCycleLength] = useState('30')
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<CycleData | null>(null)

  const protocols = [
    { name: 'Fadiman', desc: '1 day on, 2 days off', icon: FiDroplet },
    { name: 'Stamets', desc: '4 days on, 3 days off', icon: FiZap },
    { name: 'Custom', desc: 'Define your own', icon: FiTarget },
  ]

  const handleCreate = async () => {
    if (!intention.trim()) {
      setError('Please set an intention for your cycle')
      return
    }
    setLoading(true)
    setError('')
    setActiveAgentId(SCHEDULE_AGENT_ID)

    const message = `Protocol: ${protocol}, Dose: ${doseAmount}mg, Intention: "${intention}", Start Date: ${startDate}, Cycle Length: ${cycleLength} days`

    try {
      const result = await callAIAgent(message, SCHEDULE_AGENT_ID)
      setActiveAgentId(null)

      if (result?.success) {
        const data = safeParseResult(result)
        if (data) {
          const newCycle: CycleData = {
            protocol,
            intention,
            schedule: Array.isArray(data?.schedule) ? data.schedule : [],
            rating_questions: Array.isArray(data?.rating_questions) ? data.rating_questions : [],
            dose_amount: parseFloat(doseAmount) || 0.1,
            start_date: startDate,
            cycle_summary: data?.cycle_summary ?? '',
            total_days: typeof data?.total_days === 'number' ? data.total_days : parseInt(cycleLength) || 30,
            total_dose_days: typeof data?.total_dose_days === 'number' ? data.total_dose_days : 0,
          }
          setPreview(newCycle)
        } else {
          setError('Could not parse agent response. Please try again.')
        }
      } else {
        setError(result?.error ?? 'Failed to generate schedule. Please try again.')
      }
    } catch (e) {
      setError('Network error. Please try again.')
    }
    setLoading(false)
  }

  const confirmCycle = () => {
    if (preview) {
      setToStorage('md_cycle', preview)
      onCycleCreated(preview)
      setPreview(null)
      setIntention('')
      onClose()
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto bg-background border-border">
        <DialogHeader>
          <DialogTitle>New Cycle Setup</DialogTitle>
          <DialogDescription>Choose your protocol and set your intention</DialogDescription>
        </DialogHeader>

        {preview ? (
          <div className="space-y-4">
            <div className="p-3 rounded-lg" style={{ background: 'hsl(142 60% 35% / 0.1)', border: '1px solid hsl(142 60% 35% / 0.3)' }}>
              <div className="flex items-center gap-2 mb-2">
                <FiCheck className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} />
                <span className="font-medium text-sm">Schedule Generated</span>
              </div>
              {preview.cycle_summary && <p className="text-xs text-muted-foreground mb-2">{preview.cycle_summary}</p>}
              <div className="flex gap-4 text-xs text-muted-foreground">
                <span>{preview.total_days} days total</span>
                <span>{preview.total_dose_days} dose days</span>
                <span>{(Array.isArray(preview?.rating_questions) ? preview.rating_questions : []).length} rating questions</span>
              </div>
            </div>

            {/* Schedule Preview */}
            <div>
              <h4 className="text-sm font-medium mb-2">Schedule Preview</h4>
              <div className="grid grid-cols-7 gap-1">
                {(Array.isArray(preview?.schedule) ? preview.schedule.slice(0, 28) : []).map((day) => (
                  <div key={day.date} className="text-center p-1 rounded text-[10px]" style={{ background: day.is_dose_day ? 'hsl(142 60% 35% / 0.2)' : 'hsl(150 30% 6% / 0.5)' }}>
                    <span className={day.is_dose_day ? 'font-medium' : 'text-muted-foreground'}>{day.day_number}</span>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4 mt-2 text-[10px] text-muted-foreground">
                <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-sm" style={{ background: 'hsl(142 60% 35% / 0.2)' }} /> Dose day</div>
                <div className="flex items-center gap-1"><div className="w-2 h-2 rounded-sm" style={{ background: 'hsl(150 30% 6% / 0.5)' }} /> Rest day</div>
              </div>
            </div>

            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setPreview(null)} className="flex-1 border-border">Back</Button>
              <Button onClick={confirmCycle} className="flex-1" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>Start Cycle</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Protocol Selection */}
            <div>
              <Label className="text-sm mb-2 block">Protocol</Label>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {protocols.map(p => {
                  const Icon = p.icon
                  const isSelected = protocol === p.name
                  return (
                    <button key={p.name} onClick={() => setProtocol(p.name)} className="flex-shrink-0 flex flex-col items-center p-3 rounded-xl transition-all min-w-[100px]" style={{ background: isSelected ? 'hsl(142 60% 35% / 0.15)' : 'hsl(150 30% 6% / 0.5)', border: isSelected ? '1px solid hsl(142 60% 35% / 0.5)' : '1px solid hsl(150 22% 15%)' }}>
                      <Icon className="w-5 h-5 mb-1" style={{ color: isSelected ? 'hsl(142 60% 35%)' : 'hsl(120 12% 60%)' }} />
                      <span className="text-xs font-medium">{p.name}</span>
                      <span className="text-[10px] text-muted-foreground mt-0.5">{p.desc}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Dose Amount */}
            <div>
              <Label htmlFor="dose" className="text-sm mb-1 block">Dose Amount (mg)</Label>
              <Input id="dose" type="number" step="0.01" min="0.01" value={doseAmount} onChange={(e) => setDoseAmount(e.target.value)} placeholder="0.1" className="bg-secondary border-border" />
            </div>

            {/* Intention */}
            <div>
              <Label htmlFor="intention" className="text-sm mb-1 block">Intention</Label>
              <Textarea id="intention" value={intention} onChange={(e) => setIntention(e.target.value)} placeholder="e.g., Enhance creative thinking and reduce anxiety..." rows={3} className="bg-secondary border-border resize-none" />
            </div>

            {/* Cycle Length */}
            <div>
              <Label htmlFor="length" className="text-sm mb-1 block">Cycle Length (days)</Label>
              <Input id="length" type="number" min="7" max="90" value={cycleLength} onChange={(e) => setCycleLength(e.target.value)} className="bg-secondary border-border" />
            </div>

            {/* Start Date */}
            <div>
              <Label htmlFor="start" className="text-sm mb-1 block">Start Date</Label>
              <Input id="start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-secondary border-border" />
            </div>

            {error && <p className="text-sm" style={{ color: 'hsl(0 63% 50%)' }}>{error}</p>}

            <Button onClick={handleCreate} disabled={loading} className="w-full gap-2" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>
              {loading ? (
                <>
                  <div className="h-4 w-4 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: 'hsl(120 15% 98%)', borderTopColor: 'transparent' }} />
                  Generating your schedule...
                </>
              ) : (
                <>
                  <FiCalendar className="w-4 h-4" /> Create My Schedule
                </>
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ---- JOURNAL SCREEN ----

function JournalScreen({
  cycle,
  entries,
  setEntries,
  activeAgentId,
  setActiveAgentId,
  sampleMode,
}: {
  cycle: CycleData | null
  entries: JournalEntry[]
  setEntries: (entries: JournalEntry[]) => void
  activeAgentId: string | null
  setActiveAgentId: (id: string | null) => void
  sampleMode: boolean
}) {
  const activeCycle = sampleMode ? SAMPLE_CYCLE : cycle
  const activeEntries = sampleMode ? SAMPLE_ENTRIES : entries

  const [prompts, setPrompts] = useState<JournalPrompt[]>([])
  const [encouragement, setEncouragement] = useState('')
  const [reflectionSummary, setReflectionSummary] = useState('')
  const [journalText, setJournalText] = useState('')
  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [loadingPrompts, setLoadingPrompts] = useState(false)
  const [expandedPrompt, setExpandedPrompt] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  const todayDay = getTodayScheduleDay(activeCycle)
  const currentDay = getCurrentDay(activeCycle)
  const daysUntilDose = getDaysUntilNextDose(activeCycle)
  const ratingQuestions = Array.isArray(activeCycle?.rating_questions) ? activeCycle.rating_questions : []

  // Check if already journaled today
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const alreadyJournaled = activeEntries.some(e => e.date === todayStr)

  useEffect(() => {
    // Init ratings with defaults
    const defaults: Record<string, number> = {}
    ratingQuestions.forEach(q => { defaults[q.id] = 5 })
    setRatings(defaults)
  }, [activeCycle]) // eslint-disable-line react-hooks/exhaustive-deps

  const fetchPrompts = async () => {
    if (!activeCycle) return
    setLoadingPrompts(true)
    setError('')
    setActiveAgentId(JOURNAL_AGENT_ID)

    const lastEntries = activeEntries.slice(-3).map(e => `Day ${e.cycle_day}: ${(e.journal_text ?? '').slice(0, 100)}`).join('; ')
    const message = `Intention: "${activeCycle.intention}", Cycle Day: ${currentDay}, Is Dose Day: ${todayDay?.is_dose_day ?? false}, Protocol: ${activeCycle.protocol}, Previous Entries: ${lastEntries || 'None yet'}`

    try {
      const result = await callAIAgent(message, JOURNAL_AGENT_ID)
      setActiveAgentId(null)

      if (result?.success) {
        const data = safeParseResult(result)
        if (data) {
          setPrompts(Array.isArray(data?.prompts) ? data.prompts : [])
          setEncouragement(data?.encouragement ?? '')
          setReflectionSummary(data?.reflection_summary ?? '')
        }
      } else {
        setError(result?.error ?? 'Failed to generate prompts')
      }
    } catch {
      setError('Network error. Please try again.')
    }
    setLoadingPrompts(false)
  }

  const handleSubmitEntry = () => {
    if (!journalText.trim() && Object.keys(ratings).length === 0) return

    const newEntry: JournalEntry = {
      date: todayStr,
      cycle_day: currentDay,
      journal_text: journalText,
      ratings,
      prompts_used: prompts.map(p => p.id),
    }

    const updated = [...entries, newEntry]
    setEntries(updated)
    setToStorage('md_journal_entries', updated)
    setSubmitted(true)
    setJournalText('')
  }

  if (!activeCycle) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
        <FiEdit3 className="w-12 h-12 text-muted-foreground mb-4" />
        <h2 className="text-lg font-semibold mb-2">No Active Cycle</h2>
        <p className="text-sm text-muted-foreground text-center">Set up a cycle first to start journaling your experience.</p>
      </div>
    )
  }

  return (
    <ScrollArea className="h-[calc(100vh-80px)]">
      <div className="p-4 pb-6 space-y-4">
        {/* Intention Reminder */}
        <div className="p-3 rounded-xl" style={{ background: 'hsl(142 60% 35% / 0.08)', border: '1px solid hsl(142 60% 35% / 0.2)' }}>
          <div className="flex items-center gap-2 mb-1">
            <FiTarget className="w-3.5 h-3.5" style={{ color: 'hsl(142 60% 35%)' }} />
            <span className="text-xs font-medium" style={{ color: 'hsl(142 60% 35%)' }}>Your Intention</span>
          </div>
          <p className="text-sm text-muted-foreground">{activeCycle.intention}</p>
        </div>

        {/* Today Status */}
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="text-xs" style={{ borderColor: todayDay?.is_dose_day ? 'hsl(142 60% 35%)' : 'hsl(150 22% 15%)', color: todayDay?.is_dose_day ? 'hsl(142 60% 35%)' : 'hsl(120 12% 60%)' }}>
            Day {currentDay} {todayDay?.is_dose_day ? '- Dose Day' : '- Rest Day'}
          </Badge>
          {!todayDay?.is_dose_day && daysUntilDose > 0 && (
            <span className="text-xs text-muted-foreground">Next dose in {daysUntilDose} day{daysUntilDose > 1 ? 's' : ''}</span>
          )}
        </div>

        {submitted ? (
          <Card className="border-0" style={{ background: 'hsl(142 60% 35% / 0.1)', border: '1px solid hsl(142 60% 35% / 0.3)' }}>
            <CardContent className="p-5 text-center">
              <FiCheck className="w-10 h-10 mx-auto mb-3" style={{ color: 'hsl(142 60% 35%)' }} />
              <h3 className="font-semibold mb-1">Entry Saved</h3>
              <p className="text-sm text-muted-foreground">Great job staying consistent with your practice.</p>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Generate Prompts Button */}
            {prompts.length === 0 && !loadingPrompts && (
              <Button onClick={fetchPrompts} className="w-full gap-2" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>
                <FiEdit3 className="w-4 h-4" /> Start Today's Journal
              </Button>
            )}

            {loadingPrompts && <LoadingSkeleton message="Crafting journal prompts..." />}

            {error && <p className="text-sm" style={{ color: 'hsl(0 63% 50%)' }}>{error}</p>}

            {/* Encouragement */}
            {encouragement && (
              <div className="p-3 rounded-xl" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                <p className="text-sm text-muted-foreground italic">{encouragement}</p>
              </div>
            )}

            {/* Prompts */}
            {prompts.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium flex items-center gap-2"><FiMessageCircle className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Journal Prompts</h3>
                {prompts.map(p => (
                  <button key={p.id} onClick={() => setExpandedPrompt(expandedPrompt === p.id ? null : p.id)} className="w-full text-left p-3 rounded-lg transition-all" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <Badge variant="outline" className="text-[10px] mb-1" style={{ borderColor: 'hsl(150 22% 15%)', color: 'hsl(120 12% 60%)' }}>{p.category ?? 'prompt'}</Badge>
                        <p className="text-sm">{p.prompt_text}</p>
                      </div>
                      {expandedPrompt === p.id ? <FiChevronUp className="w-4 h-4 text-muted-foreground flex-shrink-0 mt-1" /> : <FiChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0 mt-1" />}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Journal Text */}
            {(prompts.length > 0 || alreadyJournaled) && (
              <>
                <div>
                  <Label className="text-sm mb-1 block">Your Journal Entry</Label>
                  <Textarea value={journalText} onChange={(e) => setJournalText(e.target.value)} placeholder="Write freely about your experience today..." rows={6} className="bg-secondary border-border resize-none" />
                </div>

                {/* Rating Sliders */}
                {ratingQuestions.length > 0 && (
                  <div className="space-y-4">
                    <h3 className="text-sm font-medium flex items-center gap-2"><FiStar className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Daily Ratings</h3>
                    {ratingQuestions.map(q => (
                      <div key={q.id} className="p-3 rounded-lg" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                        <p className="text-sm mb-2">{q.question}</p>
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] text-muted-foreground w-16 text-right">{q.low_anchor}</span>
                          <Slider value={[ratings[q.id] ?? 5]} onValueChange={(v) => setRatings(prev => ({ ...prev, [q.id]: v[0] }))} min={1} max={10} step={1} className="flex-1" />
                          <span className="text-[10px] text-muted-foreground w-16">{q.high_anchor}</span>
                        </div>
                        <div className="text-center mt-1">
                          <span className="text-xs font-medium" style={{ color: 'hsl(142 60% 35%)' }}>{ratings[q.id] ?? 5}/10</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reflection Summary */}
                {reflectionSummary && (
                  <div className="p-3 rounded-xl" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                    <h4 className="text-xs font-medium mb-1 text-muted-foreground">Reflection</h4>
                    {renderMarkdown(reflectionSummary)}
                  </div>
                )}

                {/* Submit */}
                <Button onClick={handleSubmitEntry} disabled={!journalText.trim()} className="w-full gap-2" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>
                  <FiCheck className="w-4 h-4" /> Submit Entry
                </Button>
              </>
            )}
          </>
        )}

        {/* Past Entries */}
        <Separator className="my-4" />
        <h3 className="text-sm font-medium">Past Entries</h3>
        {activeEntries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No entries yet. Start journaling to see your history.</p>
        ) : (
          <div className="space-y-2">
            {[...activeEntries].reverse().map((entry, i) => {
              const entryRatings = Object.values(entry?.ratings ?? {})
              const avgRating = entryRatings.length > 0 ? (entryRatings.reduce((a, b) => a + b, 0) / entryRatings.length).toFixed(1) : '-'
              return (
                <Card key={`entry-${i}`} className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">{entry.date}</span>
                        <Badge variant="outline" className="text-[10px]" style={{ borderColor: 'hsl(150 22% 15%)', color: 'hsl(120 12% 60%)' }}>Day {entry.cycle_day}</Badge>
                      </div>
                      <span className="text-xs font-medium" style={{ color: 'hsl(142 60% 35%)' }}>Avg: {avgRating}</span>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-2">{entry.journal_text}</p>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </div>
    </ScrollArea>
  )
}

// ---- INSIGHTS SCREEN ----

function InsightsScreen({
  cycle,
  entries,
  activeAgentId,
  setActiveAgentId,
  sampleMode,
}: {
  cycle: CycleData | null
  entries: JournalEntry[]
  activeAgentId: string | null
  setActiveAgentId: (id: string | null) => void
  sampleMode: boolean
}) {
  const activeCycle = sampleMode ? SAMPLE_CYCLE : cycle
  const activeEntries = sampleMode ? SAMPLE_ENTRIES : entries

  const [themes, setThemes] = useState<Theme[]>([])
  const [ratingTrends, setRatingTrends] = useState<RatingTrend[]>([])
  const [progressNarrative, setProgressNarrative] = useState('')
  const [observations, setObservations] = useState<Observation[]>([])
  const [overallMoodTrend, setOverallMoodTrend] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetched, setFetched] = useState(false)
  const [error, setError] = useState('')

  const fetchInsights = async () => {
    if (!activeCycle) return
    setLoading(true)
    setError('')
    setFetched(false)
    setActiveAgentId(PATTERN_AGENT_ID)

    const ratingQuestions = Array.isArray(activeCycle?.rating_questions) ? activeCycle.rating_questions : []
    const entriesPayload = activeEntries.map(e => ({
      date: e.date,
      cycle_day: e.cycle_day,
      journal_text: e.journal_text,
      ratings: e.ratings,
    }))

    const message = `Intention: "${activeCycle.intention}", Protocol: ${activeCycle.protocol}, Journal Entries: ${JSON.stringify(entriesPayload)}, Rating Questions: ${JSON.stringify(ratingQuestions)}`

    try {
      const result = await callAIAgent(message, PATTERN_AGENT_ID)
      setActiveAgentId(null)

      if (result?.success) {
        const data = safeParseResult(result)
        if (data) {
          setThemes(Array.isArray(data?.themes) ? data.themes : [])
          setRatingTrends(Array.isArray(data?.rating_trends) ? data.rating_trends : [])
          setProgressNarrative(data?.progress_narrative ?? '')
          setObservations(Array.isArray(data?.observations) ? data.observations : [])
          setOverallMoodTrend(data?.overall_mood_trend ?? '')
          setFetched(true)
        }
      } else {
        setError(result?.error ?? 'Failed to analyze patterns')
      }
    } catch {
      setError('Network error. Please try again.')
    }
    setLoading(false)
  }

  const getObservationIcon = (type: string) => {
    const t = (type ?? '').toLowerCase()
    if (t.includes('trend') || t.includes('progress')) return FiTrendingUp
    if (t.includes('pattern') || t.includes('observation')) return FiEye
    if (t.includes('suggestion') || t.includes('recommend')) return FiMessageCircle
    if (t.includes('milestone') || t.includes('achieve')) return FiAward
    return FiEye
  }

  if (!activeCycle) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
        <FiBarChart2 className="w-12 h-12 text-muted-foreground mb-4" />
        <h2 className="text-lg font-semibold mb-2">No Active Cycle</h2>
        <p className="text-sm text-muted-foreground text-center">Set up a cycle and add journal entries to see insights.</p>
      </div>
    )
  }

  if (activeEntries.length < 3 && !sampleMode) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
        <FiBarChart2 className="w-12 h-12 text-muted-foreground mb-4" />
        <h2 className="text-lg font-semibold mb-2">More Data Needed</h2>
        <p className="text-sm text-muted-foreground text-center">Complete a few more journal entries to unlock insights. ({activeEntries.length}/3 entries)</p>
        <div className="w-full max-w-[200px] h-2 rounded-full mt-4" style={{ background: 'hsl(150 22% 15%)' }}>
          <div className="h-2 rounded-full transition-all" style={{ background: 'hsl(142 60% 35%)', width: `${Math.min((activeEntries.length / 3) * 100, 100)}%` }} />
        </div>
      </div>
    )
  }

  return (
    <ScrollArea className="h-[calc(100vh-80px)]">
      <div className="p-4 pb-6 space-y-4">
        {!fetched && !loading && (
          <div className="text-center py-8">
            <FiBarChart2 className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <p className="text-sm text-muted-foreground mb-4">{activeEntries.length} journal entries ready for analysis</p>
            <Button onClick={fetchInsights} className="gap-2" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>
              <FiTrendingUp className="w-4 h-4" /> Show Insights
            </Button>
          </div>
        )}

        {loading && <LoadingSkeleton message="Analyzing patterns..." />}

        {error && <p className="text-sm" style={{ color: 'hsl(0 63% 50%)' }}>{error}</p>}

        {fetched && (
          <>
            {/* Overall Mood Trend */}
            {overallMoodTrend && (
              <Card className="border-0" style={{ background: 'hsl(142 60% 35% / 0.1)', border: '1px solid hsl(142 60% 35% / 0.3)' }}>
                <CardContent className="p-4 flex items-center gap-3">
                  <FiTrendingUp className="w-5 h-5 flex-shrink-0" style={{ color: 'hsl(142 60% 35%)' }} />
                  <div>
                    <p className="text-xs text-muted-foreground">Overall Mood Trend</p>
                    <p className="text-sm font-medium">{overallMoodTrend}</p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Themes */}
            {themes.length > 0 && (
              <div>
                <h3 className="text-sm font-medium mb-2 flex items-center gap-2"><FiStar className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Recurring Themes</h3>
                <div className="flex flex-wrap gap-2 mb-2">
                  {themes.map((t, i) => (
                    <Badge key={`theme-${i}`} variant="outline" className="text-xs gap-1" style={{ borderColor: 'hsl(142 60% 35% / 0.4)', color: 'hsl(142 60% 35%)' }}>
                      {t.theme} <span className="text-muted-foreground">x{t.frequency}</span>
                    </Badge>
                  ))}
                </div>
                {themes.map((t, i) => (
                  <div key={`theme-desc-${i}`} className="p-2 rounded-lg mb-1" style={{ background: 'hsl(150 30% 6% / 0.85)' }}>
                    <p className="text-xs text-muted-foreground"><strong className="text-foreground">{t.theme}:</strong> {t.description}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Rating Trends */}
            {ratingTrends.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-medium flex items-center gap-2"><FiActivity className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Rating Trends</h3>
                {ratingTrends.map((trend, i) => {
                  const scores = Array.isArray(trend?.scores_over_time) ? trend.scores_over_time : []
                  return (
                    <Card key={`trend-${i}`} className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-medium">{trend.question ?? trend.question_id}</p>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-[10px]" style={{ borderColor: 'hsl(150 22% 15%)', color: 'hsl(120 12% 60%)' }}>
                              {trend.trend_direction ?? 'stable'}
                            </Badge>
                            <span className="text-xs font-medium" style={{ color: 'hsl(142 60% 35%)' }}>{typeof trend.average_score === 'number' ? trend.average_score.toFixed(1) : '-'} avg</span>
                          </div>
                        </div>
                        {scores.length > 1 && (
                          <div className="h-[80px]">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={scores}>
                                <XAxis dataKey="date" tick={{ fontSize: 9, fill: 'hsl(120 12% 60%)' }} axisLine={false} tickLine={false} />
                                <YAxis domain={[0, 10]} hide />
                                <RechartsTooltip contentStyle={{ background: 'hsl(150 30% 9%)', border: '1px solid hsl(150 22% 15%)', borderRadius: '8px', fontSize: '12px', color: 'hsl(120 15% 95%)' }} />
                                <Line type="monotone" dataKey="score" stroke="hsl(142 60% 35%)" strokeWidth={2} dot={{ r: 3, fill: 'hsl(142 60% 35%)' }} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}

            {/* Progress Narrative */}
            {progressNarrative && (
              <Card className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                <CardContent className="p-4">
                  <h3 className="text-sm font-medium mb-2 flex items-center gap-2"><FiEdit3 className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Progress Narrative</h3>
                  {renderMarkdown(progressNarrative)}
                </CardContent>
              </Card>
            )}

            {/* Observations */}
            {observations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium flex items-center gap-2"><FiEye className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Observations</h3>
                {observations.map((obs, i) => {
                  const Icon = getObservationIcon(obs.type)
                  return (
                    <Card key={`obs-${i}`} className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                      <CardContent className="p-3 flex gap-3">
                        <div className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'hsl(142 60% 35% / 0.15)' }}>
                          <Icon className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} />
                        </div>
                        <div>
                          <p className="text-sm font-medium">{obs.title}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{obs.detail}</p>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </ScrollArea>
  )
}

// ---- SETTINGS SCREEN ----

function SettingsScreen({
  cycle,
  setCycle,
  entries,
  setEntries,
  settings,
  setSettings,
  sampleMode,
}: {
  cycle: CycleData | null
  setCycle: (c: CycleData | null) => void
  entries: JournalEntry[]
  setEntries: (e: JournalEntry[]) => void
  settings: SettingsData
  setSettings: (s: SettingsData) => void
  sampleMode: boolean
}) {
  const activeCycle = sampleMode ? SAMPLE_CYCLE : cycle
  const [confirmEnd, setConfirmEnd] = useState(false)

  const schedule = Array.isArray(activeCycle?.schedule) ? activeCycle.schedule : []
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const upcomingDoseDays = schedule.filter(d => d.is_dose_day && d.date >= todayStr).slice(0, 8)

  const handleEndCycle = () => {
    if (!confirmEnd) {
      setConfirmEnd(true)
      return
    }
    // Save to history
    const history = getFromStorage<any[]>('md_cycle_history', [])
    if (cycle) {
      history.push({ ...cycle, entries, ended_at: todayStr })
      setToStorage('md_cycle_history', history)
    }
    setCycle(null)
    setEntries([])
    setToStorage('md_cycle', null)
    setToStorage('md_journal_entries', [])
    setConfirmEnd(false)
  }

  const cycleHistory = getFromStorage<any[]>('md_cycle_history', [])

  return (
    <ScrollArea className="h-[calc(100vh-80px)]">
      <div className="p-4 pb-6 space-y-5">
        <h2 className="text-lg font-semibold">Settings</h2>

        {/* Reminder Time */}
        <Card className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FiClock className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} />
                <span className="text-sm font-medium">Reminder Time</span>
              </div>
              <Switch checked={settings.notification_enabled} onCheckedChange={(v) => {
                const updated = { ...settings, notification_enabled: v }
                setSettings(updated)
                setToStorage('md_settings', updated)
              }} />
            </div>
            <Input type="time" value={settings.reminder_time} onChange={(e) => {
              const updated = { ...settings, reminder_time: e.target.value }
              setSettings(updated)
              setToStorage('md_settings', updated)
            }} className="bg-secondary border-border" />
          </CardContent>
        </Card>

        {/* Dose Day Reminders */}
        {activeCycle && upcomingDoseDays.length > 0 && (
          <Card className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
            <CardContent className="p-4">
              <h3 className="text-sm font-medium mb-3 flex items-center gap-2">
                <FiCalendar className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} /> Upcoming Dose Days
              </h3>
              <div className="space-y-2">
                {upcomingDoseDays.map((day) => {
                  const isCurrentDay = day.date === todayStr
                  let dateLabel = day.date
                  try { dateLabel = format(parseISO(day.date), 'EEE, MMM d') } catch { /* use raw */ }
                  return (
                    <div key={day.date} className="flex items-center justify-between p-2 rounded-lg" style={{ background: isCurrentDay ? 'hsl(142 60% 35% / 0.1)' : 'transparent', border: isCurrentDay ? '1px solid hsl(142 60% 35% / 0.3)' : 'none' }}>
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ background: 'hsl(142 60% 35%)' }} />
                        <span className="text-sm">{dateLabel}</span>
                        {isCurrentDay && <Badge className="text-[10px] px-1.5 py-0" style={{ background: 'hsl(142 60% 35%)', color: 'hsl(120 15% 98%)' }}>Today</Badge>}
                      </div>
                      <span className="text-xs text-muted-foreground">Day {day.day_number}</span>
                    </div>
                  )
                })}
              </div>
              {settings.notification_enabled && settings.reminder_time && (
                <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1">
                  <FiClock className="w-3 h-3" /> Reminder set for {settings.reminder_time}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Active Cycle Management */}
        {cycle && (
          <Card className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
            <CardContent className="p-4">
              <h3 className="text-sm font-medium mb-3">Active Cycle</h3>
              <div className="space-y-1 text-sm text-muted-foreground mb-4">
                <p>Protocol: {cycle.protocol}</p>
                <p>Started: {cycle.start_date}</p>
                <p>Entries: {entries.length}</p>
              </div>
              <Button variant={confirmEnd ? 'destructive' : 'outline'} onClick={handleEndCycle} className="w-full gap-2">
                <FiTrash2 className="w-4 h-4" /> {confirmEnd ? 'Confirm End Cycle' : 'End Cycle'}
              </Button>
              {confirmEnd && <p className="text-xs text-muted-foreground mt-2 text-center">Click again to confirm. This will archive your current cycle.</p>}
            </CardContent>
          </Card>
        )}

        {/* Cycle History */}
        {cycleHistory.length > 0 && (
          <div>
            <h3 className="text-sm font-medium mb-2">Cycle History</h3>
            <div className="space-y-2">
              {cycleHistory.map((h: any, i: number) => (
                <Card key={`history-${i}`} className="border-0" style={{ background: 'hsl(150 30% 6% / 0.85)', border: '1px solid hsl(150 22% 15%)' }}>
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <Badge variant="outline" className="text-[10px] mb-1" style={{ borderColor: 'hsl(150 22% 15%)', color: 'hsl(120 12% 60%)' }}>{h?.protocol ?? 'Unknown'}</Badge>
                        <p className="text-xs text-muted-foreground">{h?.start_date ?? '-'} to {h?.ended_at ?? '-'}</p>
                      </div>
                      <span className="text-xs text-muted-foreground">{Array.isArray(h?.entries) ? h.entries.length : 0} entries</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* Agent Info */}
        <Separator />
        <div>
          <h3 className="text-sm font-medium mb-2">Powered By</h3>
          <div className="space-y-1.5">
            {AGENTS.map(a => (
              <div key={a.id} className="flex items-start gap-2 p-2 rounded-lg" style={{ background: 'hsl(150 30% 6% / 0.5)' }}>
                <div className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0" style={{ background: 'hsl(142 60% 35%)' }} />
                <div>
                  <p className="text-xs font-medium">{a.name}</p>
                  <p className="text-[10px] text-muted-foreground">{a.purpose}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ScrollArea>
  )
}

// ---- MAIN PAGE ----

export default function Page() {
  const [activeTab, setActiveTab] = useState<'home' | 'journal' | 'insights' | 'settings'>('home')
  const [showSetup, setShowSetup] = useState(false)
  const [sampleMode, setSampleMode] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  const [cycle, setCycle] = useState<CycleData | null>(null)
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [settings, setSettings] = useState<SettingsData>({ reminder_time: '08:00', notification_enabled: false })

  useEffect(() => {
    setMounted(true)
    setCycle(getFromStorage<CycleData | null>('md_cycle', null))
    setEntries(getFromStorage<JournalEntry[]>('md_journal_entries', []))
    setSettings(getFromStorage<SettingsData>('md_settings', { reminder_time: '08:00', notification_enabled: false }))
  }, [])

  const tabs = [
    { id: 'home' as const, icon: FiHome, label: 'Home' },
    { id: 'journal' as const, icon: FiEdit3, label: 'Journal' },
    { id: 'insights' as const, icon: FiBarChart2, label: 'Insights' },
    { id: 'settings' as const, icon: FiSettings, label: 'Settings' },
  ]

  if (!mounted) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: 'hsl(142 60% 35%)', borderTopColor: 'transparent' }} />
      </div>
    )
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground font-sans flex flex-col max-w-lg mx-auto relative">
        {/* Header */}
        <header className="flex items-center justify-between px-4 pt-4 pb-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: 'hsl(142 60% 35% / 0.15)' }}>
              <FiDroplet className="w-4 h-4" style={{ color: 'hsl(142 60% 35%)' }} />
            </div>
            <h1 className="text-base font-semibold">MicroDose</h1>
          </div>
          <div className="flex items-center gap-2">
            {activeAgentId && (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-full" style={{ background: 'hsl(142 60% 35% / 0.1)' }}>
                <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'hsl(142 60% 35%)' }} />
                <span className="text-[10px] text-muted-foreground">Processing</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Label htmlFor="sample-toggle" className="text-[10px] text-muted-foreground">Sample</Label>
              <Switch id="sample-toggle" checked={sampleMode} onCheckedChange={setSampleMode} className="scale-75" />
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-hidden">
          {activeTab === 'home' && (
            <HomeScreen
              cycle={cycle}
              entries={entries}
              onNewCycle={() => setShowSetup(true)}
              onGoToJournal={() => setActiveTab('journal')}
              sampleMode={sampleMode}
            />
          )}
          {activeTab === 'journal' && (
            <JournalScreen
              cycle={cycle}
              entries={entries}
              setEntries={setEntries}
              activeAgentId={activeAgentId}
              setActiveAgentId={setActiveAgentId}
              sampleMode={sampleMode}
            />
          )}
          {activeTab === 'insights' && (
            <InsightsScreen
              cycle={cycle}
              entries={entries}
              activeAgentId={activeAgentId}
              setActiveAgentId={setActiveAgentId}
              sampleMode={sampleMode}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsScreen
              cycle={cycle}
              setCycle={setCycle}
              entries={entries}
              setEntries={setEntries}
              settings={settings}
              setSettings={setSettings}
              sampleMode={sampleMode}
            />
          )}
        </main>

        {/* Bottom Tab Navigation */}
        <nav className="flex items-center justify-around px-2 pb-2 pt-1 border-t" style={{ borderColor: 'hsl(150 22% 15%)', background: 'hsl(150 30% 4%)' }}>
          {tabs.map(tab => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg transition-all" style={isActive ? { background: 'hsl(142 60% 35% / 0.1)' } : {}}>
                <Icon className="w-5 h-5" style={{ color: isActive ? 'hsl(142 60% 35%)' : 'hsl(120 12% 60%)' }} />
                <span className="text-[10px]" style={{ color: isActive ? 'hsl(142 60% 35%)' : 'hsl(120 12% 60%)' }}>{tab.label}</span>
              </button>
            )
          })}
        </nav>

        {/* Protocol Setup Dialog */}
        <ProtocolSetup
          open={showSetup}
          onClose={() => setShowSetup(false)}
          onCycleCreated={(newCycle) => {
            setCycle(newCycle)
            setEntries([])
            setToStorage('md_journal_entries', [])
          }}
          activeAgentId={activeAgentId}
          setActiveAgentId={setActiveAgentId}
        />
      </div>
    </ErrorBoundary>
  )
}
