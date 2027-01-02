'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { motion, AnimatePresence } from 'framer-motion'
import {
  BookOpen,
  ArrowLeft,
  Search,
  Globe,
  MapPin,
  Check,
  X,
  ChevronRight,
  Flag,
  Plus,
  Sparkles,
  CheckCircle,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  CATEGORY_TAB_CONFIG,
  getTabConfig,
  getCategoryConfig,
  type CategoryTabConfig,
} from '@/lib/data/category-tab-config'

import {
  REGIONS,
  GLOBAL_EXAMS_CATEGORIES,
  AP_CATEGORIES,
  A_LEVEL_CATEGORIES,
  IB_CATEGORIES,
  IGCSE_CATEGORIES,
  SPECIALTY_CATEGORIES,
  LANGUAGE_CATEGORIES,
  PROFESSIONAL_CATEGORIES,
  UNIVERSITIES_BY_COUNTRY_CODE,
  type ExamCategory,
} from '@/lib/data/tutor-categories'

export default function CategoriesPage() {
  const [selectedRegion, setSelectedRegion] = useState<string>('')
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>('')
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState('global')
  const [searchQuery, setSearchQuery] = useState('')
  const [customCategory, setCustomCategory] = useState('')
  const [tutorModalOpen, setTutorModalOpen] = useState(false)

  // Get countries for selected region
  const availableCountries = useMemo(() => {
    if (!selectedRegion) return []
    const region = REGIONS.find(r => r.id === selectedRegion)
    return region ? region.countries : []
  }, [selectedRegion])

  // Get selected country
  const selectedCountry = useMemo(() => {
    if (!selectedCountryCode) return null
    return availableCountries.find(c => c.code === selectedCountryCode)
  }, [selectedCountryCode, availableCountries])

  // Get national exams for selected country
  const nationalExams = useMemo(() => {
    return selectedCountry?.nationalExams || []
  }, [selectedCountry])

  // Filter specialty categories by region/country selection
  const filteredSpecialtyCategories = useMemo(() => {
    // No filter applied — show all
    if (!selectedRegion) return SPECIALTY_CATEGORIES

    // A country is selected — show only universities from that country
    if (selectedCountryCode) {
      const countryUniversities = UNIVERSITIES_BY_COUNTRY_CODE[selectedCountryCode]
      const categories: ExamCategory[] = []
      if (countryUniversities && countryUniversities.length > 0) {
        categories.push({
          id: `universities-${selectedCountryCode.toLowerCase()}`,
          label: `Universities — ${selectedCountry?.name || selectedCountryCode}`,
          exams: countryUniversities,
        })
      }
      // Always include Languages and Professional
      categories.push(...LANGUAGE_CATEGORIES, ...PROFESSIONAL_CATEGORIES)
      return categories
    }

    // Only a region is selected — show university categories for that region
    const regionId = selectedRegion
    const categories: ExamCategory[] = SPECIALTY_CATEGORIES.filter(cat => {
      // Keep non-university categories (Languages, Professional)
      if (!cat.id.startsWith('universities-')) return true
      // Keep university categories matching the selected region
      return cat.id === `universities-${regionId}`
    })
    return categories
  }, [selectedRegion, selectedCountryCode, selectedCountry])

  // Toggle category selection
  const toggleCategory = (category: string) => {
    setSelectedCategories(prev =>
      prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]
    )
  }

  // Select all in category
  const selectAllInCategory = (exams: string[]) => {
    setSelectedCategories(prev => {
      const newCategories = [...prev]
      exams.forEach(exam => {
        if (!newCategories.includes(exam)) {
          newCategories.push(exam)
        }
      })
      return newCategories
    })
  }

  // Clear all in category
  const clearAllInCategory = (exams: string[]) => {
    setSelectedCategories(prev => prev.filter(c => !exams.includes(c)))
  }

  // Remove single category
  const removeCategory = (category: string) => {
    setSelectedCategories(prev => prev.filter(c => c !== category))
  }

  // Clear all selections
  const clearAllSelections = () => {
    setSelectedCategories([])
  }

  // Add custom category
  const addCustomCategory = () => {
    if (customCategory.trim() && !selectedCategories.includes(customCategory.trim())) {
      setSelectedCategories(prev => [...prev, customCategory.trim()])
      setCustomCategory('')
    }
  }

  // Filter exams based on search
  const filterExams = (exams: string[]) => {
    if (!searchQuery) return exams
    return exams.filter(e => e.toLowerCase().includes(searchQuery.toLowerCase()))
  }

  // Render category section
  const renderCategorySection = (category: ExamCategory, config?: CategoryTabConfig) => {
    const tabConfig = config ?? getCategoryConfig(category.id)
    const Icon = tabConfig.icon
    const filteredExams = filterExams(category.exams)
    if (filteredExams.length === 0) return null

    const selectedCount = filteredExams.filter(exam => selectedCategories.includes(exam)).length

    return (
      <div key={category.id} className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className="h-4 w-4" style={{ color: tabConfig.color }} />
            <h4 className="font-semibold" style={{ color: tabConfig.color }}>
              {category.label}
            </h4>
            {selectedCount > 0 && (
              <Badge
                variant="secondary"
                className="text-xs"
                style={{
                  backgroundColor: `${tabConfig.color}33`,
                  color: tabConfig.color,
                }}
              >
                {selectedCount}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => selectAllInCategory(category.exams)}
              className="h-7 text-xs hover:opacity-80"
              style={{ color: tabConfig.color }}
            >
              All
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => clearAllInCategory(category.exams)}
              className="hover:text-foreground h-7 text-xs text-gray-500"
            >
              Clear
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {filteredExams.map(exam => (
            <label
              key={exam}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-md p-2 transition-colors',
                selectedCategories.includes(exam)
                  ? 'border bg-[rgba(0,0,0,0.04)]'
                  : 'hover:bg-background border border-transparent'
              )}
              style={
                selectedCategories.includes(exam)
                  ? { borderColor: `${tabConfig.color}4D` }
                  : undefined
              }
            >
              <Checkbox
                checked={selectedCategories.includes(exam)}
                onCheckedChange={() => toggleCategory(exam)}
              />
              <span
                className={cn(
                  'text-sm',
                  selectedCategories.includes(exam)
                    ? 'text-foreground font-medium'
                    : 'text-foreground'
                )}
              >
                {exam}
              </span>
            </label>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="bg-background min-h-screen">
      {/* Header - Full Width */}
      <header className="bg-foreground py-6 text-white">
        <div className="mx-auto max-w-full px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/">
                <Button variant="ghost" size="sm" className="text-white hover:text-gray-300">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to Home
                </Button>
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <BookOpen className="text-primary h-6 w-6" />
              <span className="text-foreground text-xl font-bold">
                Select your region and exam categories
              </span>
            </div>
            <div className="w-32" />
          </div>
        </div>
      </header>

      {/* Main Content - Full Width */}
      <main className="mx-auto max-w-full px-4 py-8 sm:px-6 lg:px-8">
        {/* Introduction */}
        <div className="mb-8 text-center">
          <p className="text-muted-foreground mx-auto max-w-2xl">
            Select your region and country to see relevant exams. All categories will be assigned to
            your selected country.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-4">
          {/* Left Column - Region, Country, Tabs & Custom Category */}
          <div className="space-y-6 lg:col-span-3">
            {/* Region & Country Dropdowns */}
            <Card>
              <CardContent className="pt-6">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {/* Region Dropdown */}
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-sm font-medium">
                      <Globe className="text-primary h-4 w-4" />
                      Region
                    </Label>
                    <Select
                      value={selectedRegion}
                      onValueChange={value => {
                        setSelectedRegion(value)
                        setSelectedCountryCode('')
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select Region" />
                      </SelectTrigger>
                      <SelectContent>
                        {REGIONS.map(region => (
                          <SelectItem key={region.id} value={region.id}>
                            {region.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Country Dropdown */}
                  <div className="space-y-2">
                    <Label className="flex items-center gap-2 text-sm font-medium">
                      <MapPin className="text-role-student h-4 w-4" />
                      Country
                    </Label>
                    <Select
                      value={selectedCountryCode}
                      onValueChange={setSelectedCountryCode}
                      disabled={!selectedRegion}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={selectedRegion ? 'Select Country' : 'Select Region first'}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {availableCountries.map(country => (
                          <SelectItem key={country.code} value={country.code}>
                            {country.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Selected Count */}
                {selectedCategories.length > 0 && (
                  <div className="mt-4 flex items-center gap-2 border-t pt-4">
                    <Check className="h-4 w-4 text-green-500" />
                    <span className="text-muted-foreground text-sm">
                      {selectedCategories.length} categor
                      {selectedCategories.length === 1 ? 'y' : 'ies'} selected
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Categories Tabs - Fixed Height Container */}
            <Card className="flex h-[500px] flex-col">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full flex-col">
                <CardHeader className="pb-0">
                  <TabsList className="grid w-full grid-cols-4 sm:grid-cols-7">
                    {CATEGORY_TAB_CONFIG.filter(config =>
                      ['global', 'ap', 'alevel', 'ib', 'igcse', 'national', 'specialties'].includes(
                        config.value
                      )
                    ).map(config => {
                      const Icon = config.icon
                      const isNational = config.value === 'national'
                      return (
                        <TabsTrigger
                          key={config.value}
                          value={config.value}
                          className={cn('text-xs data-[state=active]:bg-transparent md:text-sm')}
                          disabled={
                            isNational && (!selectedCountryCode || nationalExams.length === 0)
                          }
                          style={{ color: config.color }}
                        >
                          <Icon
                            className="mr-1 h-3 w-3 md:mr-2 md:h-4 md:w-4"
                            style={{ color: config.color }}
                          />
                          {config.label}
                        </TabsTrigger>
                      )
                    })}
                  </TabsList>
                </CardHeader>

                <CardContent className="flex-1 overflow-hidden pt-6">
                  {/* Search Bar */}
                  <div className="relative mb-4">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <Input
                      placeholder="Search categories..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  {/* Tab Contents */}
                  <div className="h-[calc(100%-60px)]">
                    {/* Global Exams Tab */}
                    <TabsContent value="global" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {GLOBAL_EXAMS_CATEGORIES.map(cat =>
                            renderCategorySection(cat, getTabConfig('global')!)
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    {/* AP Tab */}
                    <TabsContent value="ap" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {AP_CATEGORIES.map(cat =>
                            renderCategorySection(cat, getTabConfig('ap')!)
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    {/* A Level Tab */}
                    <TabsContent value="alevel" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {A_LEVEL_CATEGORIES.map(cat =>
                            renderCategorySection(cat, getTabConfig('alevel')!)
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    {/* IB Tab */}
                    <TabsContent value="ib" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {IB_CATEGORIES.map(cat =>
                            renderCategorySection(cat, getTabConfig('ib')!)
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    {/* IGCSE Tab */}
                    <TabsContent value="igcse" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {IGCSE_CATEGORIES.map(cat =>
                            renderCategorySection(cat, getTabConfig('igcse')!)
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    {/* National Tab */}
                    <TabsContent value="national" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {!selectedCountryCode ? (
                            <div className="py-12 text-center text-gray-500">
                              <Flag className="mx-auto mb-3 h-12 w-12 text-gray-300" />
                              <p>Please select a country to view national exams.</p>
                            </div>
                          ) : nationalExams.length === 0 ? (
                            <div className="py-12 text-center text-gray-500">
                              <Flag className="mx-auto mb-3 h-12 w-12 text-gray-300" />
                              <p>No national exams available for {selectedCountry?.name}.</p>
                            </div>
                          ) : (
                            nationalExams.map(cat =>
                              renderCategorySection(cat, getTabConfig('national')!)
                            )
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    {/* Specialties Tab */}
                    <TabsContent value="specialties" className="m-0 h-full">
                      <ScrollArea className="h-full pr-4">
                        <div className="space-y-6 pb-4">
                          {filteredSpecialtyCategories.length === 0 ? (
                            <div className="py-12 text-center text-gray-500">
                              <Sparkles className="mx-auto mb-3 h-12 w-12 text-gray-300" />
                              <p>No specialties available for the selected region/country.</p>
                            </div>
                          ) : (
                            filteredSpecialtyCategories.map(cat => renderCategorySection(cat))
                          )}
                        </div>
                      </ScrollArea>
                    </TabsContent>
                  </div>
                </CardContent>
              </Tabs>
            </Card>

            {/* Your Own Category Section */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Plus className="text-primary h-5 w-5" />
                  Your Own Category
                </CardTitle>
                <CardDescription>
                  Add a custom category if you don't see what you're looking for
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex gap-2">
                  <Input
                    placeholder="Enter your own category..."
                    value={customCategory}
                    onChange={e => setCustomCategory(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        addCustomCategory()
                      }
                    }}
                  />
                  <Button onClick={addCustomCategory} disabled={!customCategory.trim()}>
                    <Plus className="mr-2 h-4 w-4" />
                    Add
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Column - Selected Categories Sidebar (Shorter) & CTA */}
          <div className="space-y-6">
            {/* Selected Card - Shorter */}
            <Card className="flex h-[300px] flex-col">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <span className="bg-primary flex h-6 w-6 items-center justify-center rounded-full text-xs text-white">
                    {selectedCategories.length}
                  </span>
                  Selected
                </CardTitle>
                <CardDescription>
                  {selectedCategories.length === 0
                    ? 'No categories selected'
                    : `${selectedCategories.length} selected`}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 overflow-hidden">
                <ScrollArea className="h-full pr-2">
                  <div className="flex flex-wrap gap-2">
                    {selectedCategories.map(cat => (
                      <Badge
                        key={cat}
                        variant="secondary"
                        className="bg-primary/20 text-foreground hover:bg-primary/30 cursor-pointer pr-1"
                      >
                        {cat}
                        <button
                          onClick={() => removeCategory(cat)}
                          className="ml-1 rounded-full p-0.5 hover:bg-red-100"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
              {selectedCategories.length > 0 && (
                <CardContent className="pt-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearAllSelections}
                    className="w-full"
                  >
                    Clear All
                  </Button>
                </CardContent>
              )}
            </Card>

            {/* CTA - Now aligned with Your Own Category */}
            <Card className="border-primary/30 to-primary/10 bg-gradient-to-br from-[#60A5FA]/10">
              <CardContent className="pt-6">
                <p className="text-muted-foreground mb-4 text-sm">
                  Create an account and start sharing your expertise.
                </p>
                <Button
                  className="bg-role-student hover:bg-role-student w-full"
                  onClick={() => setTutorModalOpen(true)}
                >
                  Become a Tutor
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      {/* Coming Soon Modal */}
      <TutorComingSoonModal isOpen={tutorModalOpen} onClose={() => setTutorModalOpen(false)} />
    </div>
  )
}

// Coming Soon Modal Component for Tutor Application
const TutorComingSoonModal = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    about: '',
    socialMedia: '',
  })
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'tutor',
          ...formData,
        }),
      })

      const data = await response.json()

      if (response.ok) {
        setSubmitted(true)
      } else {
        setError(data.error || 'Failed to submit. Please try again.')
      }
    } catch {
      setError('Network error. Please check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AnimatePresence mode="wait">
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
        >
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative w-full max-w-md rounded-2xl border border-black/10 bg-white/90 p-8 shadow-2xl backdrop-blur-xl"
          >
            <button
              onClick={onClose}
              className="text-muted-foreground absolute right-4 top-4 p-2 transition-colors hover:text-black"
            >
              <X className="h-5 w-5" />
            </button>

            {!submitted ? (
              <>
                <div className="mb-6 text-center">
                  <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
                    <Sparkles className="h-3 w-3" />
                    Coming Soon
                  </div>
                  <h3 className="text-foreground mb-2 text-xl font-bold">
                    Apply to Become a Tutor
                  </h3>
                  <p className="text-muted-foreground text-sm">
                    We&apos;re preparing an amazing platform for tutors. Pre-register now and
                    we&apos;ll notify you when we launch!
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <Input
                    type="text"
                    placeholder="Name"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    required
                    className="text-foreground w-full border border-black/10 bg-black/5 placeholder:text-zinc-500"
                  />
                  <Input
                    type="email"
                    placeholder="Email"
                    value={formData.email}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    required
                    className="text-foreground w-full border border-black/10 bg-black/5 placeholder:text-zinc-500"
                  />
                  <textarea
                    placeholder="Tell us about your tutoring experience (500 characters max)"
                    value={formData.about}
                    onChange={e =>
                      setFormData({ ...formData, about: e.target.value.slice(0, 500) })
                    }
                    required
                    rows={3}
                    className="text-foreground w-full resize-none rounded-lg border border-black/10 bg-black/5 px-3 py-2 text-sm placeholder:text-zinc-500"
                  />
                  <Input
                    type="text"
                    placeholder="Social media (optional)"
                    value={formData.socialMedia}
                    onChange={e => setFormData({ ...formData, socialMedia: e.target.value })}
                    className="text-foreground w-full border border-black/10 bg-black/5 placeholder:text-zinc-500"
                  />
                  {error && <p className="text-center text-sm text-red-500">{error}</p>}
                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-emerald-700 py-3 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading ? 'Submitting...' : 'Confirm'}
                  </Button>
                </form>
              </>
            ) : (
              <div className="py-8 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
                  <CheckCircle className="h-8 w-8 text-emerald-700" />
                </div>
                <h3 className="text-foreground mb-2 text-xl font-bold">Thank You!</h3>
                <p className="text-muted-foreground">
                  We&apos;ve received your application. We&apos;ll be in touch soon!
                </p>
                <Button
                  onClick={onClose}
                  className="text-foreground mt-6 bg-black/10 hover:bg-black/20"
                >
                  Close
                </Button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
