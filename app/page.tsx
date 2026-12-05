"use client"

import type React from "react"

import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import {
  Play,
  Pause,
  RotateCcw,
  Upload,
  Repeat,
  Music,
  Volume2,
  Clock,
  SkipBack,
  SkipForward,
  Search,
  Save,
  Database,
  Download,
} from "lucide-react"

type SongItem = {
  id: string
  title: string
  artist?: string | null
  album?: string | null
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080").replace(/\/$/, "")

export default function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [volume, setVolume] = useState(1)
  const [audioFile, setAudioFile] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileName, setFileName] = useState<string>("")

  const [songTitle, setSongTitle] = useState("")
  const [songArtist, setSongArtist] = useState("")
  const [songAlbum, setSongAlbum] = useState("")
  const [isSavingSong, setIsSavingSong] = useState(false)
  const [libraryQuery, setLibraryQuery] = useState("")
  const [isSearchingSongs, setIsSearchingSongs] = useState(false)
  const [librarySongs, setLibrarySongs] = useState<SongItem[]>([])
  const [libraryStatus, setLibraryStatus] = useState("Use a busca para explorar suas musicas salvas.")
  const [activeRemoteSongId, setActiveRemoteSongId] = useState<string | null>(null)
  const [isLibraryOpen, setIsLibraryOpen] = useState(false)

  useEffect(() => {
    const query = libraryQuery.trim()

    if (query.length === 0) {
      setLibrarySongs([])
      setLibraryStatus("Use a busca para explorar suas musicas salvas.")
      return
    }

    if (query.length <= 3) {
      setLibraryStatus("Digite pelo menos 4 caracteres para buscar.")
      return
    }

    const timeoutId = window.setTimeout(() => {
      void searchSongs(query)
    }, 300)

    return () => window.clearTimeout(timeoutId)
  }, [libraryQuery])

  // Loop controls
  const [loopStart, setLoopStart] = useState(0)
  const [loopEnd, setLoopEnd] = useState(0)
  const [isLooping, setIsLooping] = useState(false)

  useEffect(() => {
    return () => {
      if (audioFile?.startsWith("blob:")) {
        URL.revokeObjectURL(audioFile)
      }
    }
  }, [audioFile])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const updateTime = () => setCurrentTime(audio.currentTime)
    const updateDuration = () => {
      setDuration(audio.duration)
      setLoopEnd(audio.duration)
    }

    audio.addEventListener("timeupdate", updateTime)
    audio.addEventListener("loadedmetadata", updateDuration)

    return () => {
      audio.removeEventListener("timeupdate", updateTime)
      audio.removeEventListener("loadedmetadata", updateDuration)
    }
  }, [audioFile])

  // Handle looping
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !isLooping) return

    const checkLoop = () => {
      if (audio.currentTime >= loopEnd) {
        audio.currentTime = loopStart
      }
    }

    audio.addEventListener("timeupdate", checkLoop)
    return () => audio.removeEventListener("timeupdate", checkLoop)
  }, [isLooping, loopStart, loopEnd])

  // Handle volume changes
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = volume
  }, [volume])

  const toBrowserReachableUrl = (rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl)
      if (parsed.hostname === "minio") {
        parsed.hostname = "localhost"
        if (!parsed.port) {
          parsed.port = "9000"
        }
      }
      return parsed.toString()
    } catch {
      return rawUrl
    }
  }

  const requestApi = async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    })

    const text = await response.text()
    let data: unknown = text

    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }

    if (!response.ok) {
      const errorMessage =
        typeof data === "object" && data !== null && "error" in data
          ? String((data as { error?: string }).error || `${response.status} ${response.statusText}`)
          : `${response.status} ${response.statusText}`
      throw new Error(errorMessage)
    }

    return data as T
  }

  const normalizeSongs = (payload: unknown): SongItem[] => {
    if (Array.isArray(payload)) {
      return payload.filter((item): item is SongItem => !!item && typeof item === "object" && "id" in item && "title" in item)
    }

    if (payload && typeof payload === "object") {
      const candidate = payload as { items?: SongItem[]; songs?: SongItem[]; data?: SongItem[] }
      if (Array.isArray(candidate.items)) return candidate.items
      if (Array.isArray(candidate.songs)) return candidate.songs
      if (Array.isArray(candidate.data)) return candidate.data
    }

    return []
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      const url = URL.createObjectURL(file)
      if (audioFile?.startsWith("blob:")) {
        URL.revokeObjectURL(audioFile)
      }
      setAudioFile(url)
      setSelectedFile(file)
      setFileName(file.name)
      setSongTitle(file.name.replace(/\.[^/.]+$/, ""))
      setActiveRemoteSongId(null)
      setIsPlaying(false)
      setCurrentTime(0)
      setLoopStart(0)
      setLoopEnd(0)
    }
  }

  const saveCurrentSong = async () => {
    if (!selectedFile) {
      setLibraryStatus("Selecione uma musica local antes de salvar.")
      return
    }

    setIsSavingSong(true)
    setLibraryStatus("Criando upload...")

    try {
      const uploadResult = await requestApi<{ uploadId: string; uploadUrl: string; storageKey: string }>("/uploads/", {
        method: "POST",
        body: JSON.stringify({
          filename: selectedFile.name,
          contentType: selectedFile.type || "audio/mpeg",
        }),
      })

      const uploadUrl = toBrowserReachableUrl(uploadResult.uploadUrl)
      const directUploadResponse = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": selectedFile.type || "application/octet-stream",
        },
        body: selectedFile,
      })

      if (!directUploadResponse.ok) {
        const proxyUploadResponse = await fetch(`${API_BASE_URL}/uploads/${encodeURIComponent(uploadResult.uploadId)}/proxy`, {
          method: "PUT",
          headers: {
            "Content-Type": selectedFile.type || "application/octet-stream",
          },
          body: selectedFile,
        })

        if (!proxyUploadResponse.ok) {
          const proxyText = await proxyUploadResponse.text()
          throw new Error(`Falha no upload via proxy: ${proxyUploadResponse.status} ${proxyText}`)
        }
      }

      const createdSong = await requestApi<SongItem>("/songs/", {
        method: "POST",
        body: JSON.stringify({
          uploadId: uploadResult.uploadId,
          title: songTitle.trim() || selectedFile.name.replace(/\.[^/.]+$/, ""),
          artist: songArtist.trim() || null,
          album: songAlbum.trim() || null,
        }),
      })

      setActiveRemoteSongId(createdSong.id)
      setLibraryStatus(`Musica salva com sucesso: ${createdSong.title}`)
      await searchSongs(libraryQuery)
    } catch (error) {
      setLibraryStatus(error instanceof Error ? error.message : "Falha ao salvar musica.")
    } finally {
      setIsSavingSong(false)
    }
  }

  const searchSongs = async (query: string) => {
    setIsSearchingSongs(true)
    try {
      const encoded = encodeURIComponent(query.trim())
      const result = await requestApi<unknown>(`/songs/?q=${encoded}&limit=20&offset=0`, { method: "GET" })
      const songs = normalizeSongs(result)
      setLibrarySongs(songs)
      setLibraryStatus(`${songs.length} musica(s) encontrada(s).`)
    } catch (error) {
      setLibraryStatus(error instanceof Error ? error.message : "Falha ao buscar musicas.")
    } finally {
      setIsSearchingSongs(false)
    }
  }

  const loadSongFromLibrary = async (song: SongItem) => {
    try {
      const stream = await requestApi<{ url: string }>(`/songs/${song.id}/stream`, { method: "GET" })
      const streamUrl = toBrowserReachableUrl(stream.url)

      if (audioFile?.startsWith("blob:")) {
        URL.revokeObjectURL(audioFile)
      }

      setAudioFile(streamUrl)
      setSelectedFile(null)
      setFileName(song.artist ? `${song.title} - ${song.artist}` : song.title)
      setSongTitle(song.title)
      setSongArtist(song.artist || "")
      setSongAlbum(song.album || "")
      setActiveRemoteSongId(song.id)
      setIsPlaying(false)
      setCurrentTime(0)
      setLoopStart(0)
      setLoopEnd(0)
      setLibraryStatus(`Carregada: ${song.title}`)
      setIsLibraryOpen(false)
    } catch (error) {
      setLibraryStatus(error instanceof Error ? error.message : "Falha ao carregar stream da musica.")
    }
  }

  const togglePlayPause = () => {
    const audio = audioRef.current
    if (!audio) return

    if (isPlaying) {
      audio.pause()
    } else {
      audio.play()
    }
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (value: number[]) => {
    const audio = audioRef.current
    if (!audio) return

    audio.currentTime = value[0]
    setCurrentTime(value[0])
  }

  const handlePlaybackRateChange = (value: number[]) => {
    const audio = audioRef.current
    if (!audio) return

    const rate = value[0]
    audio.playbackRate = rate
    setPlaybackRate(rate)
  }

  const handleVolumeChange = (value: number[]) => {
    setVolume(value[0])
  }

  const handleLoopRangeChange = (value: number[]) => {
    setLoopStart(value[0])
    setLoopEnd(value[1])
  }

  const setLoopStartToCurrent = () => {
    setLoopStart(currentTime)
  }

  const setLoopEndToCurrent = () => {
    setLoopEnd(currentTime)
  }

  const resetPosition = () => {
    const audio = audioRef.current
    if (!audio) return

    audio.currentTime = 0
    setCurrentTime(0)
  }

  const skipBackward = () => {
    const audio = audioRef.current
    if (!audio) return

    audio.currentTime = Math.max(0, audio.currentTime - 10)
    setCurrentTime(audio.currentTime)
  }

  const skipForward = () => {
    const audio = audioRef.current
    if (!audio) return

    audio.currentTime = Math.min(duration, audio.currentTime + 10)
    setCurrentTime(audio.currentTime)
  }

  const formatTime = (time: number) => {
    const minutes = Math.floor(time / 60)
    const seconds = Math.floor(time % 60)
    return `${minutes}:${seconds.toString().padStart(2, "0")}`
  }

  const getProgressPercentage = () => {
    return duration > 0 ? (currentTime / duration) * 100 : 0
  }

  const downloadSong = async (song: SongItem) => {
    try {
      const download = await requestApi<{ url: string; filename: string }>(`/songs/${song.id}/download`, { method: "GET" })
      const downloadUrl = toBrowserReachableUrl(download.url)
      const link = document.createElement("a")
      link.href = downloadUrl
      link.download = download.filename
      link.rel = "noopener"
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      setLibraryStatus(`Iniciando download: ${download.filename}`)
    } catch (error) {
      setLibraryStatus(error instanceof Error ? error.message : "Falha ao iniciar o download da musica.")
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-2 sm:p-4">
      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-2 sm:gap-3">
            <div className="p-2 sm:p-3 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full">
              <Music className="w-6 h-6 sm:w-8 sm:h-8 text-white" />
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">
              Web Music Player
            </h1>
          </div>
          <p className="text-slate-400 text-sm sm:text-base">audio control with precision timing</p>
        </div>

        {/* Upload Screen - Only show when no file is loaded */}
        {!audioFile ? (
          <div className="min-h-[60vh] flex items-center justify-center px-4">
            <div className="max-w-sm sm:max-w-md w-full space-y-4 sm:space-y-6">
              <div className="text-center space-y-3 sm:space-y-4">
                <div className="mx-auto p-4 sm:p-6 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full w-fit">
                  <Music className="w-8 h-8 sm:w-12 sm:h-12 text-white" />
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-200 mb-2">Upload Your Audio</h2>
                  <p className="text-slate-400 text-sm sm:text-base">
                    Get started by selecting an audio file to analyze and control
                  </p>
                </div>
              </div>

              <div className="relative">
                <Input
                  id="audio-file"
                  type="file"
                  accept="audio/*"
                  onChange={handleFileUpload}
                  ref={fileInputRef}
                  className="hidden"
                />
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  variant="outline"
                  className="w-full h-24 sm:h-32 border-dashed border-2 border-slate-600 hover:border-purple-400 bg-slate-800/30 hover:bg-slate-700/50 text-slate-300 transition-all duration-300 hover:scale-105"
                >
                  <div className="flex flex-col items-center gap-2 sm:gap-4">
                    <div className="p-2 sm:p-4 bg-slate-700/50 rounded-full">
                      <Upload className="w-6 h-6 sm:w-8 sm:h-8" />
                    </div>
                    <div className="text-center">
                      <div className="font-semibold text-sm sm:text-lg">Choose Audio File</div>
                      <div className="text-xs sm:text-sm text-slate-400 mt-1">Click to browse and load locally</div>
                    </div>
                  </div>
                </Button>
              </div>

              <div className="text-center">
                <div className="flex items-center justify-center gap-2 sm:gap-4 text-xs text-slate-500 flex-wrap">
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 bg-purple-500 rounded-full"></div>
                    <span>Position Control</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 bg-pink-500 rounded-full"></div>
                    <span>Speed Control</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span>Loop Sections</span>
                  </div>
                </div>
              </div>

              <div className="text-center">
                <p className="text-xs text-slate-500">Depois de carregar, voce pode salvar no backend e pesquisar sua biblioteca.</p>
              </div>
            </div>
          </div>
        ) : (
          /* Mobile: Stack vertically, Desktop: Horizontal layout */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
            {/* Main Player Section */}
            <div className="lg:col-span-2 space-y-4 sm:space-y-6">
              <Card className="bg-slate-800/50 border-slate-700 backdrop-blur-sm">
                <CardContent className="p-4 sm:p-6 space-y-4 sm:space-y-6">
                  {/* File Upload Section (minimalist when loaded) */}
                  <div className="space-y-3 sm:space-y-4">
                    <div className="flex items-center gap-2">
                      <Upload className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
                      <Label htmlFor="audio-file" className="text-base sm:text-lg font-semibold text-slate-200">
                        Audio File
                      </Label>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-slate-700/50 rounded-lg">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <Music className="w-4 h-4 text-green-400 flex-shrink-0" />
                        <span className="text-slate-200 font-medium truncate text-sm sm:text-base">{fileName}</span>
                        <Badge variant="secondary" className="bg-green-500/20 text-green-400 text-xs flex-shrink-0">
                          {selectedFile ? "Local" : "Streaming"}
                        </Badge>
                      </div>
                      <Button
                        onClick={() => fileInputRef.current?.click()}
                        variant="ghost"
                        size="sm"
                        className="text-slate-400 hover:text-slate-200 flex-shrink-0 text-xs sm:text-sm"
                      >
                        Change
                      </Button>
                      <Input
                        id="audio-file"
                        type="file"
                        accept="audio/*"
                        onChange={handleFileUpload}
                        ref={fileInputRef}
                        className="hidden"
                      />
                    </div>
                  </div>

                  <audio ref={audioRef} src={audioFile} />

                  {/* Progress Section */}
                  <div className="space-y-3 sm:space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-slate-400" />
                        <span className="text-slate-300 font-mono text-sm sm:text-lg">{formatTime(currentTime)}</span>
                      </div>
                      <div className="text-slate-400 font-mono text-sm sm:text-lg">{formatTime(duration)}</div>
                    </div>

                    {/* Enhanced Progress Bar */}
                    <div className="relative">
                      <div className="h-2 sm:h-3 bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-150"
                          style={{ width: `${getProgressPercentage()}%` }}
                        />
                      </div>
                      <Slider
                        value={[currentTime]}
                        max={duration}
                        step={0.1}
                        onValueChange={handleSeek}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Main Controls */}
                  <div className="flex items-center justify-center gap-3 sm:gap-4 py-2 sm:py-4">
                    {/* Loop Button */}
                    <Button
                      onClick={() => setIsLooping(!isLooping)}
                      variant={isLooping ? "default" : "outline"}
                      size="lg"
                      className={
                        isLooping
                          ? "bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 w-12 h-12 sm:w-16 sm:h-16"
                          : "border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-300 w-12 h-12 sm:w-16 sm:h-16"
                      }
                    >
                      <Repeat className="w-5 h-5 sm:w-6 sm:h-6" />
                    </Button>

                    {/* Skip Backward 10s */}
                    <Button
                      onClick={skipBackward}
                      variant="outline"
                      size="lg"
                      className="border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-300 w-12 h-12 sm:w-16 sm:h-16"
                    >
                      <div className="flex flex-col items-center">
                        <SkipBack className="w-4 h-4 sm:w-5 sm:h-5" />
                        <span className="text-xs">10s</span>
                      </div>
                    </Button>

                    {/* Play/Pause Button */}
                    <Button
                      onClick={togglePlayPause}
                      size="lg"
                      className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 shadow-lg shadow-purple-500/25"
                    >
                      {isPlaying ? (
                        <Pause className="w-6 h-6 sm:w-10 sm:h-10" />
                      ) : (
                        <Play className="w-6 h-6 sm:w-10 sm:h-10 ml-1" />
                      )}
                    </Button>

                    {/* Skip Forward 10s */}
                    <Button
                      onClick={skipForward}
                      variant="outline"
                      size="lg"
                      className="border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-300 w-12 h-12 sm:w-16 sm:h-16"
                    >
                      <div className="flex flex-col items-center">
                        <SkipForward className="w-4 h-4 sm:w-5 sm:h-5" />
                        <span className="text-xs">10s</span>
                      </div>
                    </Button>

                    {/* Reset/Replay Button */}
                    <Button
                      onClick={resetPosition}
                      variant="outline"
                      size="lg"
                      className="border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-300 w-12 h-12 sm:w-16 sm:h-16"
                    >
                      <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
                    </Button>
                  </div>

                  {/* Volume Control */}
                  <div className="space-y-3 sm:space-y-4">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400" />
                      <Label className="text-sm sm:text-base font-medium text-slate-200">Volume</Label>
                      <Badge variant="secondary" className="bg-slate-500/20 text-slate-300 text-xs">
                        {Math.round(volume * 100)}%
                      </Badge>
                    </div>
                    <div className="relative">
                      <Slider
                        value={[volume]}
                        min={0}
                        max={1}
                        step={0.01}
                        onValueChange={handleVolumeChange}
                        className="w-full [&_[role=slider]]:bg-gradient-to-r [&_[role=slider]]:from-purple-500 [&_[role=slider]]:to-pink-500 [&_.bg-primary]:bg-gradient-to-r [&_.bg-primary]:from-purple-500 [&_.bg-primary]:to-pink-500"
                      />
                    </div>
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>0%</span>
                      <span>25%</span>
                      <span>50%</span>
                      <span>75%</span>
                      <span>100%</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Speed Control Section */}
              <Card className="bg-slate-800/50 border-slate-700 backdrop-blur-sm">
                <CardContent className="p-4 sm:p-6 space-y-4 sm:space-y-6">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <Volume2 className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
                    <h3 className="text-lg sm:text-xl font-semibold text-slate-200">Playback Speed</h3>
                    <Badge variant="secondary" className="bg-purple-500/20 text-purple-300 text-xs sm:text-sm">
                      {playbackRate.toFixed(2)}x
                    </Badge>
                  </div>

                  <div className="relative">
                    <Slider
                      value={[playbackRate]}
                      min={0.2}
                      max={1.8}
                      step={0.05}
                      onValueChange={handlePlaybackRateChange}
                      className="w-full [&_[role=slider]]:bg-gradient-to-r [&_[role=slider]]:from-purple-500 [&_[role=slider]]:to-pink-500 [&_.bg-primary]:bg-gradient-to-r [&_.bg-primary]:from-purple-500 [&_.bg-primary]:to-pink-500"
                    />
                  </div>

                  <div className="flex justify-between text-xs text-slate-400">
                    <span>0.2x</span>
                    <span>0.6x</span>
                    <span className="font-semibold text-purple-400">1.0x</span>
                    <span>1.4x</span>
                    <span>1.8x</span>
                  </div>

                  {/* Speed Preset Buttons - Responsive grid */}
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 sm:gap-2">
                    {[0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2].map((speed) => (
                      <Button
                        key={speed}
                        onClick={() => handlePlaybackRateChange([speed])}
                        variant={playbackRate === speed ? "default" : "outline"}
                        size="sm"
                        className={
                          playbackRate === speed
                            ? "bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white border-0 text-xs h-8"
                            : "border-slate-600 bg-slate-800/30 hover:bg-slate-700/50 text-slate-300 text-xs h-8"
                        }
                      >
                        {speed}x
                      </Button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Loop Controls - Full width on mobile, sidebar on desktop */}
            <div className="lg:col-span-1">
              <Card className="bg-slate-800/50 border-slate-700 backdrop-blur-sm h-full">
                <CardHeader className="pb-3 sm:pb-4">
                  <CardTitle className="text-lg sm:text-xl flex items-center gap-2 sm:gap-3 text-slate-200">
                    <div className="p-1.5 sm:p-2 bg-gradient-to-r from-green-500 to-emerald-500 rounded-lg">
                      <Repeat className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                    </div>
                    <div>
                      <div>Loop Control</div>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 sm:space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                    <div className="space-y-3">
                      <Label className="text-slate-300 font-medium text-sm sm:text-base">
                        Loop Start: <span className="font-mono text-green-400">{formatTime(loopStart)}</span>
                      </Label>
                      <Button
                        onClick={setLoopStartToCurrent}
                        variant="outline"
                        className="w-full border-slate-600 bg-slate-800/30 hover:bg-slate-700/50 text-slate-300 text-xs sm:text-sm h-8 sm:h-auto"
                      >
                        Set Current as Start
                      </Button>
                    </div>
                    <div className="space-y-3">
                      <Label className="text-slate-300 font-medium text-sm sm:text-base">
                        Loop End: <span className="font-mono text-green-400">{formatTime(loopEnd)}</span>
                      </Label>
                      <Button
                        onClick={setLoopEndToCurrent}
                        variant="outline"
                        className="w-full border-slate-600 bg-slate-800/30 hover:bg-slate-700/50 text-slate-300 text-xs sm:text-sm h-8 sm:h-auto"
                      >
                        Set Current as End
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-3 sm:space-y-4">
                    <Label className="text-slate-300 font-medium text-sm sm:text-base">Loop Range</Label>
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs text-slate-400">
                        <span>Start: {formatTime(loopStart)}</span>
                        <span>End: {formatTime(loopEnd)}</span>
                      </div>
                      <div className="relative">
                        <Slider
                          value={[loopStart, loopEnd]}
                          max={duration}
                          step={0.1}
                          onValueChange={handleLoopRangeChange}
                          className="w-full [&_[role=slider]]:bg-gradient-to-r [&_[role=slider]]:from-purple-500 [&_[role=slider]]:to-pink-500 [&_.bg-primary]:bg-gradient-to-r [&_.bg-primary]:from-purple-500 [&_.bg-primary]:to-pink-500"
                        />
                      </div>
                      <div className="flex justify-between text-xs text-slate-400">
                        <span>0:00</span>
                        <span>{formatTime(duration)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-3 sm:p-4 bg-slate-800/50 rounded-lg">
                    <Label className="text-slate-300 font-medium text-sm sm:text-base">Enable Loop</Label>
                    <Button
                      onClick={() => setIsLooping(!isLooping)}
                      variant={isLooping ? "default" : "outline"}
                      className={
                        isLooping
                          ? "bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-xs sm:text-sm h-8 sm:h-auto"
                          : "border-slate-600 bg-slate-800/30 hover:bg-slate-700/50 text-slate-300 text-xs sm:text-sm h-8 sm:h-auto"
                      }
                    >
                      {isLooping ? "ON" : "OFF"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>

      <Dialog open={isLibraryOpen} onOpenChange={setIsLibraryOpen}>
        <DialogTrigger asChild>
          <Button
            className="fixed right-4 bottom-4 sm:right-6 sm:bottom-6 z-40 h-12 px-4 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 shadow-lg shadow-purple-900/40"
          >
            <Database className="w-4 h-4 mr-2" />
            Library
          </Button>
        </DialogTrigger>

        <DialogContent className="max-w-3xl border-slate-700 bg-slate-900/95 text-slate-100 backdrop-blur-sm p-0 overflow-hidden">
          <DialogHeader className="px-5 sm:px-6 pt-5 sm:pt-6 pb-3 border-b border-slate-700/80 bg-gradient-to-r from-slate-900 to-slate-800/90">
            <DialogTitle className="text-base sm:text-lg flex items-center gap-2">
              <Database className="w-4 h-4 text-purple-300" />
              Saved Music Library
            </DialogTitle>
          </DialogHeader>

          <div className="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-auto">
            <div className="rounded-xl border border-slate-700 bg-gradient-to-r from-slate-900/70 to-slate-800/40 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm sm:text-base font-semibold text-slate-100">Search Saved Tracks</p>
                  <p className="text-xs text-slate-400">Find a song and load it directly into the player</p>
                </div>
                <Badge variant="secondary" className="bg-purple-500/20 text-purple-300">
                  {librarySongs.length} result(s)
                </Badge>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={libraryQuery}
                  onChange={(event) => setLibraryQuery(event.target.value)}
                  placeholder="Ex: queen"
                  className="bg-slate-800/50 border-slate-600 text-slate-200"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      void searchSongs(libraryQuery)
                    }
                  }}
                />
                <Button
                  onClick={() => searchSongs(libraryQuery)}
                  disabled={isSearchingSongs || libraryQuery.trim().length <= 3}
                  className="bg-gradient-to-r from-slate-700 to-slate-600 hover:from-slate-600 hover:to-slate-500 text-slate-100 sm:min-w-32"
                >
                  <Search className="w-4 h-4 mr-2" />
                  {isSearchingSongs ? "Buscando..." : "Buscar"}
                </Button>
              </div>

              <div className="rounded-lg border border-slate-700 bg-slate-900/50 p-3 space-y-2 max-h-72 overflow-auto">
                {librarySongs.length === 0 ? (
                  <p className="text-sm text-slate-400">Nenhuma musica carregada na busca.</p>
                ) : (
                  librarySongs.map((song) => (
                    <div
                      key={song.id}
                      className={
                        activeRemoteSongId === song.id
                          ? "flex items-center justify-between gap-3 p-3 rounded-md bg-gradient-to-r from-purple-900/40 to-pink-900/30 border border-purple-500/40"
                          : "flex items-center justify-between gap-3 p-3 rounded-md bg-slate-800/50 border border-slate-700"
                      }
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-200 truncate">{song.title}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {song.artist || "Artista desconhecido"}
                          {song.album ? ` · ${song.album}` : ""}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => loadSongFromLibrary(song)}
                          variant={activeRemoteSongId === song.id ? "default" : "outline"}
                          className={
                            activeRemoteSongId === song.id
                              ? "bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600"
                              : "border-slate-600 bg-slate-800/40 hover:bg-slate-700/50 text-slate-300"
                          }
                        >
                          Play
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => downloadSong(song)}
                          variant="outline"
                          className="border-slate-600 bg-slate-800/50 hover:bg-slate-700 text-slate-300"
                        >
                          <Download className="w-4 h-4 mr-1" />
                          Download
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {selectedFile ? (
              <div className="rounded-xl border border-slate-700 bg-slate-900/45 p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Save className="w-4 h-4 text-pink-400" />
                    <p className="text-sm sm:text-base font-semibold text-slate-100">Save Current Local Track</p>
                  </div>
                  <Badge variant="secondary" className="bg-green-500/20 text-green-300">
                    {selectedFile.name}
                  </Badge>
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-300">Titulo</Label>
                  <Input
                    value={songTitle}
                    onChange={(event) => setSongTitle(event.target.value)}
                    placeholder="Nome da musica"
                    className="bg-slate-800/40 border-slate-600 text-slate-200"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label className="text-slate-300">Artista</Label>
                    <Input
                      value={songArtist}
                      onChange={(event) => setSongArtist(event.target.value)}
                      placeholder="Artista"
                      className="bg-slate-800/40 border-slate-600 text-slate-200"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-slate-300">Album</Label>
                    <Input
                      value={songAlbum}
                      onChange={(event) => setSongAlbum(event.target.value)}
                      placeholder="Album"
                      className="bg-slate-800/40 border-slate-600 text-slate-200"
                    />
                  </div>
                </div>

                <Button
                  onClick={saveCurrentSong}
                  disabled={isSavingSong}
                  className="w-full sm:w-auto bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {isSavingSong ? "Salvando..." : "Salvar musica atual"}
                </Button>
              </div>
            ) : null}

            <div className="rounded-md bg-slate-900/50 border border-slate-700 px-3 py-2 text-sm text-slate-300">{libraryStatus}</div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
