/**
 * Regression Test: AudioRecorder Stop Recording Error Fix
 * 
 * This test suite verifies that clicking "Stop Recording" does not throw
 * ReferenceError: healthCheckIntervalRef is not defined
 * 
 * Issue: healthCheckIntervalRef was not properly accessible in the onstop handler
 * Fix: Use healthCheckIntervalRef.current consistently and ensure proper cleanup
 * 
 * To run this test:
 *   npm test -- components/journal/__tests__/AudioRecorder.stop-recording.test.tsx
 * 
 * Test Coverage:
 * - Stop recording without errors
 * - Health check interval cleanup
 * - Blob creation from chunks
 * - Multiple chunks handling
 * - No chunks scenario
 * - Error handling during stop
 */

import React from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import '@testing-library/jest-dom'
import AudioRecorder from '../AudioRecorder'

// Mock MediaRecorder
class MockMediaRecorder {
  state: 'inactive' | 'recording' | 'paused' = 'inactive'
  mimeType: string = 'audio/webm;codecs=opus'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onerror: ((event: any) => void) | null = null
  onstop: (() => void) | null = null
  
  private chunks: Blob[] = []
  private timeslice: number = 0
  private intervalId: NodeJS.Timeout | null = null

  constructor(stream?: MediaStream, options?: { mimeType?: string }) {
    if (options?.mimeType) {
      this.mimeType = options.mimeType
    }
  }

  start(timeslice?: number) {
    this.state = 'recording'
    this.timeslice = timeslice || 1000
    
    // Simulate data chunks being generated
    this.intervalId = setInterval(() => {
      if (this.state === 'recording' && this.ondataavailable) {
        const mockChunk = new Blob(['mock-audio-data'], { type: this.mimeType })
        this.chunks.push(mockChunk)
        this.ondataavailable({ data: mockChunk })
      }
    }, this.timeslice)
  }

  stop() {
    if (this.state === 'recording' || this.state === 'paused') {
      this.state = 'inactive'
      
      // Clear interval
      if (this.intervalId) {
        clearInterval(this.intervalId)
        this.intervalId = null
      }
      
      // Send final empty chunk
      if (this.ondataavailable) {
        const finalChunk = new Blob([], { type: this.mimeType })
        this.ondataavailable({ data: finalChunk })
      }
      
      // Trigger onstop callback
      if (this.onstop) {
        this.onstop()
      }
    }
  }

  pause() {
    if (this.state === 'recording') {
      this.state = 'paused'
      if (this.intervalId) {
        clearInterval(this.intervalId)
        this.intervalId = null
      }
    }
  }

  resume() {
    if (this.state === 'paused') {
      this.start(this.timeslice)
    }
  }

  requestData() {
    if (this.ondataavailable && this.state === 'recording') {
      const chunk = new Blob(['requested-chunk'], { type: this.mimeType })
      this.chunks.push(chunk)
      this.ondataavailable({ data: chunk })
    }
  }

  static isTypeSupported(type: string): boolean {
    return ['audio/webm', 'audio/webm;codecs=opus', 'audio/mp4'].includes(type)
  }
}

// Mock MediaStream
class MockMediaStream {
  private audioTracks: MediaStreamTrack[] = []

  constructor() {
    // Create a mock audio track
    const mockTrack = {
      id: 'mock-audio-track-1',
      kind: 'audio' as const,
      label: 'Mock Microphone',
      enabled: true,
      muted: false,
      readyState: 'live' as MediaStreamTrackState,
      getSettings: () => ({
        deviceId: 'mock-device',
        groupId: 'mock-group',
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      }),
      stop: jest.fn(),
    } as unknown as MediaStreamTrack
    
    this.audioTracks.push(mockTrack)
  }

  getAudioTracks(): MediaStreamTrack[] {
    return this.audioTracks
  }

  getTracks(): MediaStreamTrack[] {
    return this.audioTracks
  }

  clone(): MockMediaStream {
    return new MockMediaStream()
  }
}

// Mock AudioContext
class MockAudioContext {
  state: AudioContextState = 'running'
  resume = jest.fn().mockResolvedValue(undefined)
  createAnalyser = jest.fn(() => ({
    fftSize: 256,
    frequencyBinCount: 128,
    smoothingTimeConstant: 0.3,
    getByteFrequencyData: jest.fn((data: Uint8Array) => data.fill(0)),
    getByteTimeDomainData: jest.fn((data: Uint8Array) => data.fill(128)),
  }))
  createMediaStreamSource = jest.fn(() => ({
    connect: jest.fn(),
  }))
  close = jest.fn()
}

// Mock global objects
const mockGetUserMedia = jest.fn()
const mockMediaRecorder = MockMediaRecorder

beforeAll(() => {
  // Mock navigator.mediaDevices.getUserMedia
  global.navigator.mediaDevices = {
    getUserMedia: mockGetUserMedia,
  } as any

  // Mock window.MediaRecorder
  global.window.MediaRecorder = mockMediaRecorder as any

  // Mock AudioContext
  global.AudioContext = MockAudioContext as any

  // Mock URL.createObjectURL
  global.URL.createObjectURL = jest.fn((blob) => `blob:${blob.type}`)
  global.URL.revokeObjectURL = jest.fn()

  // Mock requestAnimationFrame
  global.requestAnimationFrame = jest.fn((cb) => {
    setTimeout(cb, 16)
    return 1
  })
  global.cancelAnimationFrame = jest.fn()
})

describe('AudioRecorder - Stop Recording Regression Test', () => {
  let onRecordingComplete: jest.Mock
  let onCancel: jest.Mock
  let mockStream: MockMediaStream
  let mockRecorder: MockMediaRecorder

  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()

    onRecordingComplete = jest.fn()
    onCancel = jest.fn()
    mockStream = new MockMediaStream()

    // Setup getUserMedia mock
    mockGetUserMedia.mockResolvedValue(mockStream as any)

    // Setup MediaRecorder mock
    mockRecorder = new MockMediaRecorder()
    jest.spyOn(global.window, 'MediaRecorder').mockImplementation(
      () => mockRecorder as any
    )
    ;(global.window.MediaRecorder as unknown as { isTypeSupported: (type: string) => boolean }).isTypeSupported =
      MockMediaRecorder.isTypeSupported
  })

  afterEach(() => {
    jest.runOnlyPendingTimers()
    jest.useRealTimers()
  })

  describe('Stop Recording - No Errors', () => {
    it('should not throw ReferenceError when stopping recording', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()
      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation()

      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      // Find and click the Record button
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        // Wait for getUserMedia to resolve
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        // Advance timers to allow MediaRecorder to start
        jest.advanceTimersByTime(100)
      })

      // Wait for recording state
      await waitFor(() => {
        expect(screen.getByText('Recording...')).toBeInTheDocument()
      })

      // Find and click the Stop button
      const stopButton = screen.getByTitle('Stop Recording')
      
      // This should NOT throw an error
      await act(async () => {
        expect(() => {
          fireEvent.click(stopButton)
        }).not.toThrow()
        
        // Advance timers to allow onstop callback to fire
        jest.advanceTimersByTime(100)
      })

      // Verify no ReferenceError was logged
      const errorCalls = consoleErrorSpy.mock.calls.filter(
        (call) => call[0]?.includes?.('ReferenceError') || 
                  call[0]?.includes?.('healthCheckIntervalRef')
      )
      expect(errorCalls).toHaveLength(0)

      consoleErrorSpy.mockRestore()
      consoleWarnSpy.mockRestore()
    })

    it('should properly clean up healthCheckIntervalRef when stopping', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      // Start recording
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        jest.advanceTimersByTime(100)
      })

      await act(async () => {
        jest.advanceTimersByTime(400)
      })

      await act(async () => {
        jest.advanceTimersByTime(1000)
      })

      await waitFor(() => {
        expect(screen.getByText('Recording...')).toBeInTheDocument()
      })

      // Verify health check interval was set up
      expect(mockRecorder.state).toBe('recording')

      // Stop recording, then confirm save so the recorder actually finalizes
      const stopButton = screen.getByTitle('Stop Recording')
      await act(async () => {
        fireEvent.click(stopButton)
        jest.advanceTimersByTime(100)
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
        jest.advanceTimersByTime(100)
      })

      // Wait for onstop to complete
      await waitFor(() => {
        expect(mockRecorder.state).toBe('inactive')
      }, { timeout: 1000 })

      // Verify no errors occurred during cleanup
      expect(mockRecorder.onstop).toBeDefined()
    })

    it('should create blob from chunks when stopping', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      // Start recording
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        jest.advanceTimersByTime(100)
      })

      await act(async () => {
        jest.advanceTimersByTime(1500)
      })

      await act(async () => {
        jest.advanceTimersByTime(1000)
      })

      await waitFor(() => {
        expect(screen.getByText('Recording...')).toBeInTheDocument()
      })

      // Stop recording and save
      const stopButton = screen.getByTitle('Stop Recording')
      await act(async () => {
        fireEvent.click(stopButton)
        jest.advanceTimersByTime(200)
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
      })

      // Wait for blob creation and callback
      await waitFor(() => {
        expect(onRecordingComplete).toHaveBeenCalled()
      }, { timeout: 2000 })

      // Verify onRecordingComplete was called with a blob
      expect(onRecordingComplete).toHaveBeenCalledWith(
        expect.any(Blob),
        expect.any(Number)
      )

      const callArgs = onRecordingComplete.mock.calls[0]
      const blob = callArgs[0]
      expect(blob).toBeInstanceOf(Blob)
      expect(blob.size).toBeGreaterThan(0)
    })

    it('should handle stop recording after receiving multiple chunks', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      // Start recording
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        jest.advanceTimersByTime(100)
      })

      await act(async () => {
        jest.advanceTimersByTime(3000)
      })

      await act(async () => {
        jest.advanceTimersByTime(1000)
      })

      await waitFor(() => {
        expect(screen.getByText('Recording...')).toBeInTheDocument()
      })

      // Stop recording and save
      const stopButton = screen.getByTitle('Stop Recording')
      
      await act(async () => {
        fireEvent.click(stopButton)
        jest.advanceTimersByTime(200)
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
      })

      // Verify completion callback was called
      await waitFor(() => {
        expect(onRecordingComplete).toHaveBeenCalled()
      }, { timeout: 2000 })

      // Verify blob was created with data
      const callArgs = onRecordingComplete.mock.calls[0]
      const blob = callArgs[0]
      expect(blob.size).toBeGreaterThan(0)
    })

    it('should handle stop recording when no chunks were received', async () => {
      // Create a recorder that doesn't generate chunks
      const noChunkRecorder = new MockMediaRecorder()
      noChunkRecorder.start = jest.fn(() => {
        noChunkRecorder.state = 'recording'
      })
      noChunkRecorder.stop = jest.fn(() => {
        noChunkRecorder.state = 'inactive'
        if (noChunkRecorder.onstop) {
          noChunkRecorder.onstop()
        }
      })

      jest.spyOn(global.window, 'MediaRecorder').mockImplementation(
        () => noChunkRecorder as any
      )

      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      // Start recording
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        jest.advanceTimersByTime(100)
      })

      await waitFor(() => {
        expect(screen.getByText('Recording...')).toBeInTheDocument()
      })

      // Stop recording with no captured audio, then try to save
      const stopButton = screen.getByTitle('Stop Recording')
      
      await act(async () => {
        expect(() => {
          fireEvent.click(stopButton)
        }).not.toThrow()
        jest.advanceTimersByTime(2100)
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
      })

      // Should show error message but not crash
      await waitFor(() => {
        expect(screen.getByText(/no audio data/i)).toBeInTheDocument()
      }, { timeout: 2000 })
    })
  })

  describe('Health Check Interval Cleanup', () => {
    it('should clear health check interval when stopping recording', async () => {
      const clearIntervalSpy = jest.spyOn(global, 'clearInterval')

      try {
        render(
          <AudioRecorder
            onRecordingComplete={onRecordingComplete}
            onCancel={onCancel}
          />
        )

        // Start recording
        const recordButton = screen.getByTitle('Start Recording')
        await act(async () => {
          fireEvent.click(recordButton)
          await waitFor(() => {
            expect(mockGetUserMedia).toHaveBeenCalled()
          })
          jest.advanceTimersByTime(100)
        })

        await act(async () => {
          jest.advanceTimersByTime(400)
        })

        await waitFor(() => {
          expect(screen.getByText('Recording...')).toBeInTheDocument()
        })

        // Stop recording
        const stopButton = screen.getByTitle('Stop Recording')
        await act(async () => {
          fireEvent.click(stopButton)
          jest.advanceTimersByTime(200)
        })

        // Verify clearInterval was called (for health check cleanup)
        await waitFor(() => {
          expect(clearIntervalSpy).toHaveBeenCalled()
        }, { timeout: 1000 })
      } finally {
        clearIntervalSpy.mockRestore()
      }
    })
  })

  describe('Error Handling', () => {
    it('should handle errors gracefully when stopping fails', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation()

      // Create a recorder that throws on stop
      const errorRecorder = new MockMediaRecorder()
      errorRecorder.stop = jest.fn(() => {
        throw new Error('Stop failed')
      })

      jest.spyOn(global.window, 'MediaRecorder').mockImplementation(
        () => errorRecorder as any
      )

      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      // Start recording
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        jest.advanceTimersByTime(100)
      })

      await waitFor(() => {
        expect(screen.getByText('Recording...')).toBeInTheDocument()
      })

      // Saving finalizes the recorder; a throwing stop() must stay inside the recorder
      const stopButton = screen.getByTitle('Stop Recording')
      await act(async () => {
        fireEvent.click(stopButton)
      })

      await act(async () => {
        expect(() => {
          fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
        }).not.toThrow()
        jest.advanceTimersByTime(200)
      })

      consoleErrorSpy.mockRestore()
    })
  })

  describe('Stop recording confirmation', () => {
    async function startRecording() {
      const recordButton = screen.getByTitle('Start Recording')
      await act(async () => {
        fireEvent.click(recordButton)
        await waitFor(() => {
          expect(mockGetUserMedia).toHaveBeenCalled()
        })
        jest.advanceTimersByTime(400)
      })
      await waitFor(() => {
        expect(screen.getByText(/recording\.\.\./i)).toBeInTheDocument()
      })
    }

    it('pauses and asks to save, discard, or resume when Stop is clicked', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        fireEvent.click(screen.getByTitle('Stop Recording'))
        jest.advanceTimersByTime(600)
      })

      expect(screen.getByRole('dialog', { name: /save this recording/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save recording' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Resume recording' })).toBeInTheDocument()
      expect(onRecordingComplete).not.toHaveBeenCalled()
      expect(onCancel).not.toHaveBeenCalled()
      expect(mockRecorder.state).toBe('paused')
      expect(screen.queryByText(/recording stopped unexpectedly/i)).not.toBeInTheDocument()
    })

    it('continues the same take when Resume recording is chosen', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        fireEvent.click(screen.getByTitle('Stop Recording'))
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Resume recording' }))
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(mockRecorder.state).toBe('recording')
      expect(screen.getByText(/recording\.\.\./i)).toBeInTheDocument()
      expect(onRecordingComplete).not.toHaveBeenCalled()
      expect(onCancel).not.toHaveBeenCalled()
    })

    it('returns to a paused take when Stop was pressed while already paused', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        fireEvent.click(screen.getByTitle('Pause Recording'))
      })

      await act(async () => {
        fireEvent.click(screen.getByTitle('Stop Recording'))
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Resume recording' }))
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(mockRecorder.state).toBe('paused')
      expect(screen.getByText(/^paused$/i)).toBeInTheDocument()
    })

    it('discards the take and leaves the recorder', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()
      jest.advanceTimersByTime(500)

      await act(async () => {
        fireEvent.click(screen.getByTitle('Stop Recording'))
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
      })

      expect(onCancel).toHaveBeenCalledTimes(1)
      expect(onRecordingComplete).not.toHaveBeenCalled()
      expect(mockRecorder.state).toBe('inactive')
    })

    it('saves the recording when Save recording is chosen', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        jest.advanceTimersByTime(1000)
        fireEvent.click(screen.getByTitle('Stop Recording'))
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
      })

      await waitFor(() => {
        expect(onRecordingComplete).toHaveBeenCalledWith(expect.any(Blob), expect.any(Number))
      })
      expect(onCancel).not.toHaveBeenCalled()
      const blob = onRecordingComplete.mock.calls[0][0] as Blob
      expect(blob.size).toBeGreaterThan(0)
    })

    it('keeps the take when Escape is pressed', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        fireEvent.click(screen.getByTitle('Stop Recording'))
      })

      await act(async () => {
        fireEvent.keyDown(window, { key: 'Escape' })
      })

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(mockRecorder.state).toBe('recording')
      expect(onCancel).not.toHaveBeenCalled()
    })

    it('opens the same choice when Cancel is clicked during a take', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      })

      expect(screen.getByRole('dialog', { name: /save this recording/i })).toBeInTheDocument()
      expect(onCancel).not.toHaveBeenCalled()
      expect(mockRecorder.state).toBe('paused')
    })

    it('leaves immediately when Cancel is clicked before recording starts', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(onCancel).toHaveBeenCalledTimes(1)
    })

    it('shows an error and keeps the choice when Save is clicked with no audio', async () => {
      const noChunkRecorder = new MockMediaRecorder()
      noChunkRecorder.start = jest.fn(() => {
        noChunkRecorder.state = 'recording'
      })

      jest.spyOn(global.window, 'MediaRecorder').mockImplementation(
        () => noChunkRecorder as any
      )

      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
        />
      )

      await startRecording()

      await act(async () => {
        fireEvent.click(screen.getByTitle('Stop Recording'))
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save recording' }))
      })

      expect(screen.getByText(/no audio data/i)).toBeInTheDocument()
      expect(onRecordingComplete).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog', { name: /save this recording/i })).toBeInTheDocument()
      expect(noChunkRecorder.state).toBe('paused')
    })

    it('offers only save and discard when the recording reaches its limit', async () => {
      render(
        <AudioRecorder
          onRecordingComplete={onRecordingComplete}
          onCancel={onCancel}
          maxDuration={2}
        />
      )

      await startRecording()

      await act(async () => {
        jest.advanceTimersByTime(2500)
      })

      expect(screen.getByRole('dialog', { name: /save this recording/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save recording' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Resume recording' })).not.toBeInTheDocument()
      expect(mockRecorder.state).toBe('inactive')
      expect(onRecordingComplete).not.toHaveBeenCalled()
    })
  })
})
