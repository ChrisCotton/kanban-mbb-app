import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import Layout from '@/components/layout/Layout'
import InsightsView from '@/components/insights/InsightsView'
import { supabase } from '../lib/supabase'
import { getClientAuthUserForPageLoad } from '../lib/get-client-auth-user'
import GoalsHeaderStrip from '../src/components/goals/GoalsHeaderStrip'
import { useGoalsStore } from '../src/stores/goals.store'

const InsightsPage = () => {
  const router = useRouter()
  const [user, setUser] = useState(null)
  const [visionBoardImages, setVisionBoardImages] = useState([])
  const [loading, setLoading] = useState(true)

  const { goals, activeGoalFilter, setActiveGoalFilter, fetchGoals } = useGoalsStore()

  useEffect(() => {
    let cancelled = false

    const getUser = async () => {
      try {
        const signedIn = await getClientAuthUserForPageLoad()
        if (cancelled) return
        if (!signedIn) {
          await router.replace('/auth/login')
          return
        }
        setUser(signedIn)

        const { data: images, error: imagesError } = await supabase
          .from('vision_board_images')
          .select('*')
          .eq('user_id', signedIn.id)
          .eq('is_active', true)
          .order('display_order', { ascending: true })

        if (imagesError) {
          console.error('[Insights] Vision board query failed:', imagesError)
        }
        if (!cancelled) {
          setVisionBoardImages(images || [])
        }
      } catch (error) {
        if (!cancelled) {
          console.error('[Insights] Failed to load user or images:', error)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    getUser()
    return () => {
      cancelled = true
    }
  }, [router])

  useEffect(() => {
    if (user && goals.length === 0) {
      fetchGoals()
    }
  }, [user, goals.length, fetchGoals])

  const handleGoalClick = (goalId) => {
    if (activeGoalFilter === goalId) {
      setActiveGoalFilter(null)
    } else {
      setActiveGoalFilter(goalId)
    }
  }

  if (loading) {
    return (
      <Layout showCarousel={false} showNavigation={false} showTimer={false}>
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white"></div>
        </div>
      </Layout>
    )
  }

  if (!user) {
    return null
  }

  return (
    <Layout carouselImages={visionBoardImages}>
      <div className="page-content-shell">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <h1 className="page-title">AI Insights</h1>
            <p className="text-white/70">
              Generate a report from journal transcripts you marked for insights, review suggested goals, and see basic trends.
            </p>
          </div>

          <GoalsHeaderStrip
            goals={goals.filter((goal) => goal.status === 'active')}
            activeGoalId={activeGoalFilter}
            onGoalClick={handleGoalClick}
            className="mb-6"
          />

          <InsightsView />
        </div>
      </div>
    </Layout>
  )
}

export default InsightsPage
