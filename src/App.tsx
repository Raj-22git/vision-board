import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, Check, ChevronDown, Download, Flower2, ImagePlus, LockKeyhole, Menu, Plus, RotateCcw, Sparkles, Trash2, WandSparkles, X } from 'lucide-react'
import { toPng } from 'html-to-image'
import { supabase } from './lib/supabase'

const categories = ['Career & Business','Money & Financial Freedom','Health & Fitness','Love & Relationships','Travel & Adventures','Education & Personal Growth','Lifestyle & Dream Home','Spirituality & Mental Peace','Family & Friends','Hobbies & Creativity']
const aesthetics = ['Pinterest Aesthetic','Minimal & Elegant','Luxury Lifestyle','Soft & Dreamy','Modern & Bold','Editorial Magazine']
const icons = ['✳','◒','♡','⌁','✈','✦','⌂','☼','❋','✿']
type Goal = { id: string; category: string; text: string; deadline: string; affirmation?: string; image?: string }
type Step = 'goals'|'personalize'|'board'

const starter: Goal[] = [{ id: crypto.randomUUID(), category: categories[0], text: '', deadline: '' }]
const affirmations = ['I am creating a life that feels like mine.','Every small step brings my vision closer.','I have the courage to grow into my dreams.','The future I want is taking shape every day.']

export default function App() {
  const [step, setStep] = useState<Step>('goals')
  const [goals, setGoals] = useState<Goal[]>(starter)
  const [dream, setDream] = useState('')
  const [aesthetic, setAesthetic] = useState(aesthetics[0])
  const [user, setUser] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [boards, setBoards] = useState<any[]>([])
  const [boardId, setBoardId] = useState<string|null>(null)
  const [selected, setSelected] = useState<string|null>(null)
  const [panel, setPanel] = useState<'none'|'dashboard'|'edit'>('none')
  const boardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!supabase) { setNotice('Add your Supabase URL and public key to .env to start your private workspace.'); return }
    let active = true
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setUser(session?.user ?? null))
    async function startPrivateSession() {
      const { data: sessionData, error } = await supabase!.auth.getSession()
      if (error) { if (active) setNotice(error.message); return }
      if (sessionData.session) { if (active) setUser(sessionData.session.user); return }
      const { data: anonymousData, error: anonymousError } = await supabase!.auth.signInAnonymously()
      if (anonymousError) {
        if (active) setNotice('Turn on Anonymous Sign-Ins in Supabase Authentication settings, then reload this app.')
        return
      }
      if (active) setUser(anonymousData.user)
    }
    void startPrivateSession()
    return () => { active = false; data.subscription.unsubscribe() }
  }, [])
  useEffect(() => { if (user && supabase) loadBoards() }, [user])
  const current = useMemo(() => goals.find(g => g.id === selected) ?? goals[0], [goals, selected])

  async function loadBoards() {
    if (!supabase) return
    const { data } = await supabase.from('vision_boards').select('*, goals(*)').order('updated_at', { ascending: false })
    if (data) setBoards(data)
  }
  function updateGoal(id: string, field: keyof Goal, value: string) { setGoals(gs => gs.map(g => g.id === id ? { ...g, [field]: value } : g)) }
  function addGoal(category = categories[0]) { const g = { id: crypto.randomUUID(), category, text: '', deadline: '' }; setGoals(gs => [...gs, g]); setSelected(g.id) }
  function changeStep(next: Step) { setStep(next); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  async function generate() {
    const cleaned = goals.filter(g => g.text.trim())
    if (!cleaned.length) { setNotice('Add at least one goal to shape your board.'); return }
    setBusy(true); setNotice('Preparing your vision board…')
    try {
      if (!supabase) throw new Error('Supabase settings are missing. Check the project URL and public key in .env, then restart npm run dev.')
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      let session = sessionData.session
      if (!session) {
        const { data: anonymousData, error: anonymousError } = await supabase.auth.signInAnonymously()
        if (anonymousError) throw new Error(`Could not start a private session: ${anonymousError.message}. Check that Anonymous Sign-Ins are enabled in Supabase Authentication settings.`)
        session = anonymousData.session
      }
      if (!session) throw new Error('Supabase did not return a session. Reload the app and try again.')
      setUser(session.user)
      const { data, error } = await supabase!.functions.invoke('generate-board', { body: { goals: cleaned, dream, aesthetic } })
      if (error) throw error
      const enriched = cleaned.map((g, i) => ({ ...g, affirmation: data.items?.[i]?.affirmation ?? affirmations[i % affirmations.length], image: data.items?.[i]?.image_url ?? '' }))
      setGoals(enriched)
      const { data: saved, error: saveError } = await supabase.from('vision_boards').insert({ user_id: session.user.id, title: 'My 2027 vision', year: 2027, overall_description: dream, aesthetic_style: aesthetic }).select().single()
      if (saveError) throw saveError
      const rows = enriched.map((g, i) => ({ id: g.id, board_id: saved.id, category: g.category, goal_description: g.text, target_date: g.deadline ? `${g.deadline}-01` : null, no_deadline: !g.deadline, affirmation: g.affirmation, image_url: g.image || null, sort_order: i }))
      const { error: goalError } = await supabase!.from('goals').insert(rows)
      if (goalError) throw goalError
      setBoardId(saved.id); setNotice('Your vision is ready.'); setStep('board'); await loadBoards()
    } catch (e: any) {
      let message = e?.message || 'Generation did not finish. Please try again.'
      if (e?.context && typeof e.context.json === 'function') {
        try {
          const details = await e.context.clone().json()
          if (typeof details?.error === 'string') message = details.error
        } catch { /* Keep the provider error message when its response is not JSON. */ }
      }
      setNotice(message)
    }
    finally { setBusy(false) }
  }
  async function saveBoard() {
    if (!supabase || !boardId) { setNotice('Generate a board before saving changes.'); return }
    setBusy(true)
    try {
      await supabase.from('vision_boards').update({ overall_description: dream, aesthetic_style: aesthetic, updated_at: new Date().toISOString() }).eq('id', boardId)
      const { error: removeError } = await supabase.from('goals').delete().eq('board_id', boardId)
      if (removeError) throw removeError
      const { error: goalsError } = await supabase.from('goals').insert(goals.map((g, i) => ({ id: g.id, board_id: boardId, category: g.category, goal_description: g.text, target_date: g.deadline ? `${g.deadline}-01` : null, no_deadline: !g.deadline, affirmation: g.affirmation, image_url: g.image || null, sort_order: i })))
      if (goalsError) throw goalsError
      setNotice('Changes saved.'); await loadBoards()
    } finally { setBusy(false) }
  }
  async function exportBoard(ratio: 'landscape'|'phone') {
    if (!boardRef.current) return
    const node = boardRef.current
    const prior = node.dataset.ratio
    node.dataset.ratio = ratio
    try { const data = await toPng(node, { pixelRatio: 2, cacheBust: true }); const a = document.createElement('a'); a.href = data; a.download = ratio === 'phone' ? 'vision-2027-wallpaper.png' : 'vision-2027-board.png'; a.click() }
    catch { setNotice('Export could not be created. Try again after the board finishes loading.') }
    finally { if (prior) node.dataset.ratio = prior; else delete node.dataset.ratio }
  }
  async function deleteBoard(id: string) { if (!supabase) return; await supabase.from('vision_boards').delete().eq('id', id); await loadBoards() }
  async function openBoard(b: any) { setBoardId(b.id); setDream(b.overall_description || ''); setAesthetic(b.aesthetic_style || aesthetics[0]); setGoals((b.goals || []).map((g:any)=>({ id:g.id, category:g.category, text:g.goal_description, deadline:g.target_date || '', affirmation:g.affirmation, image:g.image_url || '' }))); setPanel('none'); setStep('board') }

  return <div className="app-shell">
    <header className="topbar"><button className="brand" onClick={() => { setPanel('none'); setStep('goals') }}><span className="brand-mark"><Flower2 size={20}/></span><span>vision<span className="brand-year">2027</span></span></button><nav><a href="#how">How it works</a><button className="nav-link" onClick={() => { loadBoards(); setPanel('dashboard') }}>My boards</button><span className="private-tag">Private workspace</span></nav><button className="mobile-menu" onClick={() => { loadBoards(); setPanel(panel==='dashboard'?'none':'dashboard') }} aria-label="Open menu"><Menu/></button></header>
    {panel==='dashboard' ? <main className="dashboard"><div className="section-kicker">YOUR PERSONAL SPACE</div><h1>Your visions, <em>in progress.</em></h1><p className="dashboard-sub">Every dream deserves a place to grow.</p><button className="button button-primary" onClick={()=>{setPanel('none');setStep('goals');setGoals(starter)}}><Plus size={17}/> Create a new board</button><div className="saved-grid">{boards.length ? boards.map((b:any)=><article className="saved-card" key={b.id}><div className="saved-preview" onClick={()=>openBoard(b)}><div className="preview-sun"/><strong>2027</strong><span>{b.goals?.length || 0} dreams to make real</span></div><div className="saved-meta"><div><b>{b.title}</b><small>{new Date(b.updated_at).toLocaleDateString()}</small></div><button className="icon-button danger" onClick={()=>deleteBoard(b.id)} aria-label="Delete board"><Trash2 size={16}/></button></div><button className="saved-open" onClick={()=>openBoard(b)}>Open board <ArrowRight size={14}/></button></article>) : <div className="empty-state"><span className="empty-flower">✿</span><h3>Your first vision starts here.</h3><p>Create a board and give your dreams a little room to bloom.</p><button className="button button-outline" onClick={()=>{setPanel('none');setStep('goals')}}>Start creating <ArrowRight size={15}/></button></div>}</div></main> : <>
      {step==='goals' && <main className="landing"><section className="hero"><div className="hero-copy"><div className="section-kicker"><span className="kicker-line"/> YOUR FUTURE STARTS HERE</div><h1>Dream it.<br/><em>Visualize it.</em><br/>Live it.</h1><p className="hero-text">Turn your dreams into a beautiful vision board. Set meaningful goals, visualize your future and make 2027 your year.</p><div className="hero-actions"><button className="button button-primary" onClick={()=>document.getElementById('goals')?.scrollIntoView({behavior:'smooth'})}>Create my vision board <ArrowRight size={16}/></button><a className="text-button" href="#how">Explore how it works <ArrowDown size={15}/></a></div><div className="hero-note"><span className="avatar-stack"><i>J</i><i>M</i><i>A</i></span><span>Make space for what matters.</span></div></div><div className="hero-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="sample-board"><div className="sample-top"><span>MY 2027</span><span>✳</span></div><div className="sample-image image-coast"><span>somewhere<br/>beautiful</span><div className="coast-sun"/><div className="coast-wave"/></div><div className="sample-image image-home"><div className="home-shape"/><span>slow mornings</span></div><div className="sample-image image-work"><span>make it<br/>meaningful</span><div className="work-window"/></div><div className="sample-quote">“I am becoming<br/>who I said I’d be.”</div><div className="sample-caption">a life that feels like mine</div></div><span className="art-sticker sticker-one">your year<br/>to bloom</span><span className="art-sticker sticker-two">✺</span><div className="art-tag"><span className="tag-dot"/> made for you, with care</div></div></section>
      <section id="how" className="steps-section"><div className="steps-heading"><div className="section-kicker">A LITTLE CLARITY GOES A LONG WAY</div><h2>From someday to <em>on your way.</em></h2></div><div className="steps-grid"><div className="step-card"><span className="step-num">01</span><div className="step-icon lilac">✳</div><h3>Define your dreams</h3><p>Name what you want, and give each dream a date that feels right.</p></div><div className="step-connector">···········</div><div className="step-card"><span className="step-num">02</span><div className="step-icon peach">✧</div><h3>Visualize your future</h3><p>Bring your intentions together in a board made around your life.</p></div><div className="step-connector">···········</div><div className="step-card"><span className="step-num">03</span><div className="step-icon butter">♡</div><h3>Make it happen</h3><p>Keep your vision close. Let it remind you where you’re headed.</p></div></div><div className="feature-strip"><div><Sparkles/><span><b>Personalized visuals</b><small>Built around what you actually want</small></span></div><div><Check/><span><b>Goals with a timeline</b><small>Give every dream its own deadline</small></span></div><div><WandSparkles/><span><b>Make it yours</b><small>Edit your board as life unfolds</small></span></div><div><Download/><span><b>Take it with you</b><small>Save your vision as a wallpaper</small></span></div></div></section>
      <section id="goals" className="goal-builder"><div className="builder-head"><div><div className="section-kicker">LET’S MAKE IT REAL</div><h2>Your dreams, <em>with a date.</em></h2><p>Start with what matters to you. You can always change the details later.</p></div><div className="progress-wrap"><span>STEP 01 <b>OF 03</b></span><div className="progress-track"><i style={{width:'33%'}}/></div><small>Define your dreams</small></div></div><div className="builder-layout"><aside className="category-rail"><span className="rail-label">YOUR CATEGORIES</span>{categories.map((c,i)=><button key={c} onClick={()=>addGoal(c)} className={'category-button '+(goals.some(g=>g.category===c)?'has-goals':'')}><span>{icons[i]}</span>{c}{goals.some(g=>g.category===c)&&<i/>}</button>)}</aside><div className="goal-form-area">{goals.map((g,i)=><article className="goal-card" key={g.id}><div className="goal-card-head"><span className="goal-number">DREAM {String(i+1).padStart(2,'0')}</span><span className="goal-category-pill">{icons[Math.max(0,categories.indexOf(g.category))]} &nbsp;{g.category}</span>{goals.length>1&&<button className="icon-button remove-goal" onClick={()=>setGoals(gs=>gs.filter(x=>x.id!==g.id))} aria-label="Delete goal"><X size={17}/></button>}</div><label className="field-label">What is your goal?</label><textarea value={g.text} onChange={e=>updateGoal(g.id,'text',e.target.value)} placeholder="Describe what you want to achieve..." rows={2}/><div className="deadline-row"><div><label className="field-label">By when do you want to achieve it?</label><span className="field-hint">Choose a month, or leave it open-ended.</span></div><div className="date-wrap"><input aria-label="Achievement deadline" type="month" min="2027-01" max="2027-12" value={g.deadline} onChange={e=>updateGoal(g.id,'deadline',e.target.value)}/><ChevronDown size={15}/></div></div><button className={'no-date '+(!g.deadline?'active':'')} onClick={()=>updateGoal(g.id,'deadline','')}><span>{!g.deadline&&<Check size={13}/>}</span>No specific deadline</button></article>)}<button className="add-goal" onClick={()=>addGoal(current?.category || categories[0])}><span><Plus size={17}/></span><b>Add another dream</b><small>More of what you want to make real</small></button><div className="builder-footer"><span><LockKeyhole size={13}/> Your dreams are yours alone.</span><button className="button button-primary" onClick={()=>changeStep('personalize')}>Next: make it yours <ArrowRight size={16}/></button></div></div></div></section></main>}
      {step==='personalize' && <main className="wizard"><div className="wizard-top"><button className="back-link" onClick={()=>changeStep('goals')}><ArrowLeft size={15}/> Back to dreams</button><div className="progress-wrap"><span>STEP 02 <b>OF 03</b></span><div className="progress-track"><i style={{width:'66%'}}/></div><small>Personalize your vision</small></div></div><div className="wizard-intro"><div className="section-kicker">LET IT FEEL LIKE YOURS</div><h1>Describe the life <em>you’re building.</em></h1><p>A few words can help your board feel like a reflection of you.</p></div><div className="personalize-card"><label className="field-label" htmlFor="dream">Describe your dream life in 2027.</label><textarea id="dream" className="dream-textarea" value={dream} onChange={e=>setDream(e.target.value)} placeholder="Imagine it’s December 2027. What does your ideal life look like? Where are you? What have you achieved? How do you feel?"/><div className="textarea-foot">{dream.length}/800 <span>Write a little, or a lot. Both are enough.</span></div><div className="style-heading"><div><label className="field-label">Choose your visual mood</label><span className="field-hint">Pick the one that feels most like your future.</span></div><span className="optional-label">CHOOSE ONE</span></div><div className="style-grid">{aesthetics.map((s,i)=><button className={'style-choice '+(aesthetic===s?'selected':'')} onClick={()=>setAesthetic(s)} key={s}><div className={'style-art style-'+i}><span className="style-art-shape"/><span className="style-art-line"/><span className="style-art-spark">✧</span></div><span>{s}</span>{aesthetic===s&&<i><Check size={11}/></i>}</button>)}</div><label className="upload-row"><span className="upload-icon"><ImagePlus size={19}/></span><span><b>Add a personal photo <small>OPTIONAL</small></b><small>A photo that reminds you of what you’re working toward.</small></span><input type="file" accept="image/*" onChange={e=>{if(e.target.files?.[0])setNotice('Photo upload is ready to wire to your Supabase Storage bucket.')}}/></label></div><div className="wizard-actions"><button className="button button-quiet" onClick={()=>changeStep('goals')}><ArrowLeft size={15}/> Back</button><button className="button button-primary" onClick={generate} disabled={busy}><Sparkles size={16}/>{busy?'Creating your board…':'Generate my 2027 vision board'}<ArrowRight size={15}/></button></div></main>}
      {step==='board' && <main className="editor"><div className="editor-bar"><div><div className="section-kicker">YOUR NORTH STAR</div><h1>My 2027 <em>vision.</em></h1></div><div className="editor-actions"><button className="button button-outline" onClick={()=>setPanel(panel==='edit'?'none':'edit')}><WandSparkles size={15}/> Edit board</button><button className="button button-outline" onClick={()=>exportBoard('phone')}><Download size={15}/> Phone wallpaper</button><button className="button button-primary" onClick={()=>exportBoard('landscape')}><Download size={15}/> Download board</button></div></div>{panel==='edit'&&<div className="edit-panel"><div><b>Board details</b><label>Overall vision<textarea value={dream} onChange={e=>setDream(e.target.value)} /></label><label>Visual mood<select value={aesthetic} onChange={e=>setAesthetic(e.target.value)}>{aesthetics.map(a=><option key={a}>{a}</option>)}</select></label></div><div><b>Edit a dream</b><label>Choose a card<select value={current?.id} onChange={e=>setSelected(e.target.value)}>{goals.map(g=><option key={g.id} value={g.id}>{g.text || 'Untitled dream'}</option>)}</select></label>{current&&<><label>Goal title<input value={current.text} onChange={e=>updateGoal(current.id,'text',e.target.value)}/></label><label>Affirmation<input value={current.affirmation||''} onChange={e=>updateGoal(current.id,'affirmation',e.target.value)}/></label><label>Deadline<input type="month" value={current.deadline} onChange={e=>updateGoal(current.id,'deadline',e.target.value)}/></label></>}</div><button className="button button-primary" onClick={saveBoard} disabled={busy}>Save changes</button></div>}<div className="board-wrap"><div className="vision-board" ref={boardRef} data-ratio="landscape"><div className="board-header"><div><span>THE LIFE I’M CREATING</span><h2>My vision for <em>2027</em></h2></div><div className="board-flower">✿</div></div><div className="board-collage">{goals.filter(g=>g.text.trim()).map((g,i)=><article className={'vision-tile tile-'+(i%6)} key={g.id} onClick={()=>{setSelected(g.id);setPanel('edit')}}><div className="tile-photo" style={g.image?{backgroundImage:`url(${g.image})`}:undefined}><div className="tile-glow"/><span className="tile-mark">{icons[Math.max(0,categories.indexOf(g.category))]}</span>{!g.image&&<span className="tile-art-word">{['becoming','open skies','my own way','rooted & free','little by little','abundance'][i%6]}</span>}</div><div className="tile-copy"><span className="tile-category">{g.category}</span><h3>{g.text}</h3><p>{g.affirmation || affirmations[i%affirmations.length]}</p>{g.deadline&&<small>BY {new Date(`${g.deadline}-01T00:00:00`).toLocaleDateString('en-US',{month:'long',year:'numeric'}).toUpperCase()}</small>}</div></article>)}</div><div className="board-footer"><span>✦ &nbsp; TRUST THE TIMING. KEEP SHOWING UP. &nbsp; ✦</span><small>made with intention · 2027</small></div></div></div><div className="editor-bottom"><span><Sparkles size={14}/> Keep this close. Let it pull you forward.</span><button className="button button-quiet" onClick={()=>{setStep('goals');setPanel('none')}}><RotateCcw size={14}/> Start a new board</button></div></main>}
    </>}
    <footer className="site-footer"><span className="footer-brand">vision <b>2027</b></span><span>Dream it. Visualize it. Live it.</span><span>Made with intention <i>✿</i></span></footer>
    {notice&&<div className="toast" role="status"><span>{notice}</span><button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}
  </div>
}
