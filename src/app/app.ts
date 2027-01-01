import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, PLATFORM_ID, ViewChild, computed, inject, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

interface Bulletin { id: string; title: string; body: string; progress: number; created_at: string; }
interface ServiceItem { id: string; name: string; description: string; active: boolean; }
interface StaffMember { id: string; full_name: string; first_name: string | null; last_name: string | null; dni: string | null; birth_date: string | null; company: string | null; company_id: string | null; email: string | null; login_id: string | null; shift: number; active: boolean; location_required: boolean; }
interface AttendanceRecord { id: string; staff_id: string; attendance_date: string; line_number?: number | null; latitude?: number | null; longitude?: number | null; location_accuracy?: number | null; confirmed?: boolean; confirmed_at?: string | null; recorded_by?: string; created_at?: string; }
interface OwnStaffProfile { first_name: string; last_name: string | null; dni: string | null; birth_date: string | null; contact_email: string | null; }
interface ShiftChange { id: string; previous_shift: number; new_shift: number; changed_at: string; changed_by_name: string; }
interface Company { id: string; name: string; active: boolean; }

@Component({ imports: [RouterLink, DatePipe], selector: 'app-root', styleUrl: './app.css', templateUrl: './app.html' })
export class App implements AfterViewInit, OnInit, OnDestroy {
  readonly shifts = [
    { id: 1, name: 'Turno 1', hours: '07:00 a 15:00' },
    { id: 2, name: 'Turno 2', hours: '15:00 a 23:00' },
    { id: 3, name: 'Turno 3', hours: '23:00 a 07:00' },
  ];
  readonly productionLines = Array.from({ length: 12 }, (_, index) => index + 1);
  readonly maxLocationAccuracyMeters = 100;
  readonly selectedShiftInfo = computed(() => this.shifts.find((shift) => shift.id === this.selectedShift()) ?? this.shifts[0]);
  readonly session = signal<Session | null>(null);
  readonly role = signal<'admin' | 'user'>('user');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly email = signal('');
  readonly password = signal('');
  readonly adminEmail = signal('');
  readonly adminPassword = signal('');
  readonly needsPassword = signal(false);
  readonly error = signal('');
  readonly rosterError = signal('');
  readonly message = signal('');
  readonly staffCreated = signal<{ loginId: string; email: string } | null>(null);
  readonly announcements = signal<Bulletin[]>([]);
  readonly services = signal<ServiceItem[]>([]);
  readonly staff = signal<StaffMember[]>([]);
  readonly companies = signal<Company[]>([]);
  readonly selectedCompanyId = signal('');
  readonly companyName = signal('');
  readonly attendance = signal<AttendanceRecord[]>([]);
  readonly loadingRoster = signal(false);
  readonly attendanceReport = signal<AttendanceRecord[]>([]);
  readonly ownAttendanceHistory = signal<AttendanceRecord[]>([]);
  readonly historyStart = signal('');
  readonly historyEnd = signal(this.localDate());
  readonly ownProfile = signal<OwnStaffProfile | null>(null);
  readonly profileFirstName = signal('');
  readonly profileLastName = signal('');
  readonly profileDni = signal('');
  readonly profileBirthDate = signal('');
  readonly profileEmail = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly shiftHistory = signal<ShiftChange[]>([]);
  readonly historyStaffId = signal<string | null>(null);
  readonly selectedShift = signal<number | null>(null);
  readonly selectedLoginStaffId = signal<string | null>(null);
  readonly ownStaffId = signal<string | null>(null);
  readonly ownShift = signal<number | null>(null);
  readonly staffName = signal('');
  readonly staffLastName = signal('');
  readonly staffDni = signal('');
  readonly staffBirthDate = signal('');
  readonly staffEmail = signal('');
  readonly staffPassword = signal('');
  readonly staffPin = signal('');
  readonly staffSearch = signal('');
  readonly personnelShiftFilter = signal<number | null>(null);
  readonly staffShift = signal(1);
  readonly editingStaffId = signal<string | null>(null);
  readonly selectedStaffId = signal<string | null>(null);
  readonly editFirstName = signal('');
  readonly editLastName = signal('');
  readonly editDni = signal('');
  readonly editBirthDate = signal('');
  readonly editEmail = signal('');
  readonly editCompanyId = signal('');
  readonly editShift = signal(1);
  readonly savingAttendance = signal<string | null>(null);
  readonly selectingAttendanceFor = signal<string | null>(null);
  readonly todayDate = this.localDate();
  readonly attendanceDate = signal(this.todayDate);
  readonly currentTime = signal(this.formatCurrentTime());
  readonly userCount = signal(0);
  readonly tab = signal<'overview' | 'users' | 'updates' | 'services' | 'personnel' | 'attendance' | 'my-attendance' | 'report' | 'information'>('overview');
  readonly inviteEmail = signal('');
  readonly inviteName = signal('');
  readonly updateTitle = signal('');
  readonly updateBody = signal('');
  readonly progress = signal(0);
  readonly newServiceName = signal('');
  readonly newServiceDescription = signal('');
  readonly isAdmin = computed(() => this.role() === 'admin');
  readonly displayName = computed(() => this.session()?.user.user_metadata['full_name'] || this.session()?.user.email?.split('@')[0] || 'colaborador');
  private authSubscription?: { unsubscribe: () => void };
  private workspaceUserId: string | null = null;
  @ViewChild('accessCanvas') private accessCanvas?: ElementRef<HTMLCanvasElement>;
  private readonly platformId = inject(PLATFORM_ID);
  private animationFrame = 0;
  private resizeCanvas?: () => void;
  private clockInterval?: ReturnType<typeof setInterval>;

  constructor(readonly auth: SupabaseService) {}

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId) || !this.accessCanvas) return;
    const canvas = this.accessCanvas.nativeElement;
    const context = canvas.getContext('2d');
    if (!context) return;
    let width = 0;
    let height = 0;
    let pulseRadius = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particles = Array.from({ length: 20 }, () => ({
      x: Math.random(), y: Math.random(),
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00018,
      radius: Math.random() * 1.3 + 0.6,
    }));
    const resize = (): void => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth; height = window.innerHeight;
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    this.resizeCanvas = resize;
    resize();
    const draw = (): void => {
      context.clearRect(0, 0, width, height);
      pulseRadius = (pulseRadius + 0.55) % (Math.max(width, height) * 0.62);
      const pulseAlpha = Math.max(0, 0.08 * (1 - pulseRadius / (Math.max(width, height) * 0.62)));
      context.beginPath(); context.arc(width * 0.3, height * 0.52, pulseRadius, 0, Math.PI * 2);
      context.strokeStyle = `rgba(0,230,118,${pulseAlpha})`; context.lineWidth = 1; context.stroke();
      for (let index = 0; index < particles.length; index++) {
        const particle = particles[index];
        if (!reducedMotion) { particle.x = (particle.x + particle.vx + 1) % 1; particle.y = (particle.y + particle.vy + 1) % 1; }
        const x = particle.x * width; const y = particle.y * height;
        context.beginPath(); context.arc(x, y, particle.radius, 0, Math.PI * 2);
        context.fillStyle = 'rgba(0,230,118,.62)'; context.fill();
        for (let otherIndex = index + 1; otherIndex < particles.length; otherIndex++) {
          const other = particles[otherIndex];
          const dx = x - other.x * width; const dy = y - other.y * height;
          const distance = Math.hypot(dx, dy);
          if (distance < 125) {
            context.beginPath(); context.moveTo(x, y); context.lineTo(other.x * width, other.y * height);
            context.strokeStyle = `rgba(0,230,118,${(1 - distance / 125) * 0.14})`;
            context.lineWidth = 0.7; context.stroke();
          }
        }
      }
      if (!reducedMotion) this.animationFrame = window.requestAnimationFrame(draw);
    };
    window.addEventListener('resize', resize);
    this.resizeCanvas = () => window.removeEventListener('resize', resize);
    draw();
  }

  async ngOnInit(): Promise<void> {
    this.clockInterval = globalThis.setInterval(() => this.currentTime.set(this.formatCurrentTime()), 1000);
    if (!this.auth.client) { this.loading.set(false); return; }
    const { data } = this.auth.client.auth.onAuthStateChange((event: AuthChangeEvent, session) => {
      this.session.set(session);
      if (session) {
        this.needsPassword.set(session.user.user_metadata['must_set_password'] === true);
        if (event !== 'INITIAL_SESSION' && event !== 'TOKEN_REFRESHED') {
          globalThis.setTimeout(() => void this.loadWorkspace(session), 0);
        }
      } else {
        this.role.set('user'); this.needsPassword.set(false); this.announcements.set([]); this.services.set([]);
        this.ownStaffId.set(null); this.ownShift.set(null); this.staff.set([]); this.attendance.set([]);
        this.workspaceUserId = null;
      }
    });
    this.authSubscription = data.subscription;
    const { data: sessionData } = await this.auth.client.auth.getSession();
    this.session.set(sessionData.session);
    if (sessionData.session) {
      this.needsPassword.set(sessionData.session.user.user_metadata['must_set_password'] === true);
      await this.loadWorkspace(sessionData.session);
    }
    this.loading.set(false);
  }

  ngOnDestroy(): void {
    this.authSubscription?.unsubscribe();
    if (this.clockInterval) globalThis.clearInterval(this.clockInterval);
    if (this.animationFrame) window.cancelAnimationFrame(this.animationFrame);
    this.resizeCanvas?.();
  }
  inputValue(event: Event): string { return (event.target as HTMLInputElement).value; }
  numberValue(event: Event): number { return Number((event.target as HTMLInputElement).value); }
  activeService(service: ServiceItem): boolean { return service.active; }
  setTab(value: 'overview' | 'users' | 'updates' | 'services' | 'personnel' | 'attendance' | 'my-attendance' | 'report' | 'information'): void {
    this.tab.set(value); this.error.set(''); this.message.set('');
    if (value === 'personnel' && this.isAdmin()) void Promise.all([this.loadStaff(), this.loadCompanies()]);
    if (value === 'attendance') void this.loadAttendanceReport();
    if (value === 'my-attendance' || value === 'report') void this.loadOwnAttendanceHistory();
    if (value === 'information') void this.loadOwnProfile();
  }

  ownHistory(): AttendanceRecord[] {
    return this.ownAttendanceHistory().filter((record) =>
      (!this.historyStart() || record.attendance_date >= this.historyStart()) &&
      (!this.historyEnd() || record.attendance_date <= this.historyEnd()));
  }

  async saveOwnProfile(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.rpc('update_my_staff_profile', {
      p_first_name: this.profileFirstName().trim(),
      p_last_name: this.profileLastName().trim(),
      p_dni: this.profileDni().trim(),
      p_birth_date: this.profileBirthDate() || null,
      p_contact_email: this.profileEmail().trim(),
    });
    if (error) { this.busy.set(false); this.error.set(error.message); return; }
    const fullName = `${this.profileFirstName().trim()} ${this.profileLastName().trim()}`.trim();
    const { error: authError } = await this.auth.client.auth.updateUser({ data: { ...this.session()?.user.user_metadata, full_name: fullName } });
    if (authError) { this.busy.set(false); this.error.set(authError.message); return; }
    this.ownProfile.set({ first_name: this.profileFirstName().trim(), last_name: this.profileLastName().trim() || null, dni: this.profileDni().trim() || null, birth_date: this.profileBirthDate() || null, contact_email: this.profileEmail().trim() || null });
    this.busy.set(false); this.message.set('Tus datos se actualizaron correctamente.');
  }

  async changeOwnPassword(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.auth.client) return;
    if (!/^\d{6}$/.test(this.newPassword())) { this.error.set('El PIN debe tener exactamente 6 dígitos.'); return; }
    if (this.newPassword() !== this.confirmPassword()) { this.error.set('Los PIN no coinciden.'); return; }
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.auth.updateUser({ password: this.newPassword() });
    this.busy.set(false);
    if (error) { this.error.set(error.message); return; }
    this.newPassword.set(''); this.confirmPassword.set(''); this.message.set('Tu PIN se cambió correctamente.');
  }

  async setStaffPin(event: Event, member: StaffMember): Promise<void> {
    event.preventDefault();
    if (!this.auth.client || !this.isAdmin()) return;
    if (!/^\d{6}$/.test(this.staffPin())) { this.error.set('El PIN debe tener exactamente 6 dígitos.'); return; }
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.functions.invoke('admin-update-staff', {
      body: { action: 'set_pin', staff_id: member.id, pin: this.staffPin() },
    });
    this.busy.set(false);
    if (error) { this.error.set(await this.functionError(error)); return; }
    this.staffPin.set('');
    this.message.set(`PIN actualizado para ${member.full_name}.`);
    await this.loadStaff();
  }

  async downloadOwnReport(): Promise<void> {
    const rows = this.ownHistory();
    const csv = ['Fecha,Asistencia,Línea', ...rows.map((row) => `${row.attendance_date},Registrada,${row.line_number ? `Línea ${row.line_number}` : ''}`)].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'mi-reporte-de-asistencia.csv'; link.click(); URL.revokeObjectURL(url);
  }

  async selectShift(value: number): Promise<void> {
    if (this.session() && !this.isAdmin() && this.ownShift() !== value) return;
    this.selectedShift.set(value); this.error.set(''); this.message.set('');
    if (!this.auth.client) return;
    this.loadingRoster.set(true); this.rosterError.set('');
    try {
      const result = this.session() && !this.isAdmin()
        ? await this.auth.client.from('my_staff_roster').select('id,full_name,shift,location_required').eq('shift', value)
        : await this.auth.client.from('staff_roster').select('id,full_name,shift,location_required').eq('shift', value).order('full_name');
      if (result.error) {
        this.staff.set([]);
        this.rosterError.set(`Supabase no pudo cargar el turno: ${result.error.message}. Verifica que las migraciones estén aplicadas.`);
        return;
      }
      this.staff.set((result.data ?? []) as StaffMember[]);
      if (this.session()) {
        const { data: attendance, error } = await this.auth.client.from('attendance')
          .select('id,staff_id,attendance_date,line_number').eq('attendance_date', this.attendanceDate());
        if (error) this.error.set(`No se pudo cargar la asistencia: ${error.message}`);
        this.attendance.set((attendance ?? []) as AttendanceRecord[]);
      } else this.attendance.set([]);
    } catch (cause) {
      this.staff.set([]);
      this.rosterError.set(cause instanceof Error ? `No se pudo conectar con Supabase: ${cause.message}` : 'No se pudo conectar con Supabase. Revisa tu conexión e inténtalo otra vez.');
    } finally {
      this.loadingRoster.set(false);
    }
  }
  chooseShift(value: number): void {
    this.selectedShift.set(value); this.error.set(''); this.message.set('');
    this.selectedLoginStaffId.set(null); this.password.set('');
    if (!this.session() || !this.isAdmin()) void this.selectShift(value);
  }

  chooseLoginStaff(member: StaffMember): void {
    if (member.shift !== this.selectedShift()) return;
    this.selectedLoginStaffId.set(member.id);
    this.password.set('');
    this.error.set('');
  }

  backToAccessOptions(): void {
    this.selectedShift.set(null);
    this.selectedLoginStaffId.set(null);
    this.password.set('');
    this.error.set('');
    this.message.set('');
    this.rosterError.set('');
    this.staff.set([]);
    this.attendance.set([]);
  }

  async registerAttendance(member: StaffMember, lineNumber: number): Promise<void> {
    if (!this.auth.client || !this.session()) return;
    if (!Number.isInteger(lineNumber) || lineNumber < 1 || lineNumber > 12) {
      this.error.set('Selecciona una línea del 1 al 12.'); return;
    }
    if (!this.isAdmin() && member.id !== this.ownStaffId()) {
      this.error.set('Solo puedes registrar tu propia asistencia.'); return;
    }
    this.savingAttendance.set(member.id); this.error.set(''); this.message.set('');
    let location: GeolocationPosition | null = null;
    if (member.location_required) {
      try {
        location = await this.getCurrentLocation();
      } catch (error) {
        this.savingAttendance.set(null);
        this.error.set(error instanceof Error ? error.message : 'No se pudo obtener la ubicación. Activa el GPS y permite el acceso a la ubicación.');
        return;
      }
    }
    const { error } = await this.auth.client.from('attendance').insert({
      staff_id: member.id,
      attendance_date: this.attendanceDate(),
      line_number: lineNumber,
      latitude: location?.coords.latitude ?? null,
      longitude: location?.coords.longitude ?? null,
      location_accuracy: location?.coords.accuracy ?? null,
      recorded_by: this.session()!.user.id,
    });
    this.savingAttendance.set(null);
    if (error) { this.error.set(error.code === '23505' ? 'La asistencia de esta persona ya fue registrada hoy.' : error.message); return; }
    this.attendance.update((rows) => [...rows, { id: member.id, staff_id: member.id, attendance_date: this.attendanceDate(), line_number: lineNumber, latitude: location?.coords.latitude ?? null, longitude: location?.coords.longitude ?? null, location_accuracy: location?.coords.accuracy ?? null }]);
    this.selectingAttendanceFor.set(null);
    this.message.set(`Asistencia registrada para ${member.full_name} en la Línea ${lineNumber}.`);
  }

  private getCurrentLocation(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Este dispositivo o navegador no permite obtener la ubicación.'));
        return;
      }
      let bestPosition: GeolocationPosition | null = null;
      let watchId: number | null = null;
      let timeoutId: number | null = null;
      const stopWatching = (): void => {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        if (timeoutId !== null) window.clearTimeout(timeoutId);
      };
      const finishWithBestPosition = (): void => {
        stopWatching();
        if (!bestPosition) {
          reject(new Error('No se recibió una ubicación. Activa el GPS preciso y vuelve a intentarlo.'));
          return;
        }
        if (bestPosition.coords.accuracy > this.maxLocationAccuracyMeters) {
          reject(new Error(`La ubicación sigue siendo imprecisa (±${Math.round(bestPosition.coords.accuracy)} m). Activa la ubicación precisa del dispositivo e inténtalo de nuevo.`));
          return;
        }
        resolve(bestPosition);
      };
      timeoutId = window.setTimeout(finishWithBestPosition, 20000);
      watchId = navigator.geolocation.watchPosition((position) => {
        if (!bestPosition || position.coords.accuracy < bestPosition.coords.accuracy) bestPosition = position;
        if (position.coords.accuracy <= 30) finishWithBestPosition();
      }, (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          stopWatching();
          reject(new Error('Permite el acceso preciso a la ubicación para registrar tu asistencia.'));
        }
      }, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
    });
  }

  locationAccuracyMeters(accuracy: number): number { return Math.round(accuracy); }
  openLineSelection(member: StaffMember): void {
    this.selectingAttendanceFor.set(member.id); this.error.set(''); this.message.set('');
  }

  cancelLineSelection(): void { this.selectingAttendanceFor.set(null); }

  hasAttendance(staffId: string): boolean { return this.attendance().some((row) => row.staff_id === staffId); }
  attendanceLine(staffId: string): number | null { return this.attendance().find((row) => row.staff_id === staffId)?.line_number ?? null; }
  hasReportAttendance(staffId: string): boolean { return this.attendanceReport().some((row) => row.staff_id === staffId); }
  reportRecord(staffId: string): AttendanceRecord | undefined { return this.attendanceReport().find((row) => row.staff_id === staffId); }
  attendanceCount(): number { return this.attendanceReport().length; }
  pendingAttendanceCount(): number { return Math.max(0, this.staff().length - this.attendanceCount()); }
  pendingConfirmationCount(): number { return this.attendanceReport().filter((record) => !record.confirmed).length; }
  confirmedAttendanceCount(shift: number): number { const ids = new Set(this.staffForShift(shift).map((member) => member.id)); return this.attendanceReport().filter((record) => ids.has(record.staff_id) && record.confirmed).length; }
  hasActiveCompanies(): boolean { return this.companies().some((company) => company.active); }
  staffForShift(shift: number): StaffMember[] { return this.staff().filter((member) => member.shift === shift && member.active); }
  allStaffForShift(shift: number): StaffMember[] { return this.staff().filter((member) => member.shift === shift); }
  personnelShifts() { return this.shifts.filter((shift) => this.personnelShiftFilter() === null || shift.id === this.personnelShiftFilter()); }
  filteredStaffForShift(shift: number): StaffMember[] {
    const query = this.staffSearch().trim().toLocaleLowerCase();
    return this.allStaffForShift(shift).filter((member) => !query ||
      [member.full_name, member.login_id, member.company, member.dni]
        .some((value) => value?.toLocaleLowerCase().includes(query)));
  }
  shiftName(shift: number): string { return this.shifts.find((item) => item.id === shift)?.name ?? `Turno ${shift}`; }

  async toggleShiftHistory(member: StaffMember): Promise<void> {
    if (this.historyStaffId() === member.id) { this.historyStaffId.set(null); return; }
    this.historyStaffId.set(member.id); this.shiftHistory.set([]);
    if (!this.auth.client) return;
    const { data, error } = await this.auth.client.from('staff_shift_history')
      .select('id,previous_shift,new_shift,changed_at,changed_by_name').eq('staff_id', member.id).order('changed_at', { ascending: false });
    if (error) { this.error.set(error.message); return; }
    this.shiftHistory.set((data ?? []) as ShiftChange[]);
  }

  async addStaff(event: Event): Promise<void> {
    event.preventDefault(); if (!this.auth.client) return;
    const company = this.companies().find((item) => item.id === this.selectedCompanyId());
    if (!company) { this.error.set('Selecciona una empresa contratada.'); return; }
    this.busy.set(true); this.error.set(''); this.message.set(''); this.staffCreated.set(null);
    const contactEmail = this.staffEmail().trim();
    const { data, error } = await this.auth.client.functions.invoke('admin-create-staff', { body: {
      first_name: this.staffName().trim(),
      last_name: this.staffLastName().trim(),
      dni: this.staffDni().trim(),
      birth_date: this.staffBirthDate(),
      company_id: company.id,
      shift: this.staffShift(),
      email: contactEmail,
      pin: this.staffPassword(),
    } });
    this.busy.set(false);
    if (error) {
      let detail = error.message;
      if (error.context instanceof Response) {
        try { detail = (await error.context.json() as { error?: string }).error ?? detail; } catch { /* Keep the SDK message. */ }
      }
      this.error.set(detail); return;
    }
    if (!data?.login_id) { this.error.set('No se pudo generar el ID de acceso.'); return; }
    this.staffName.set(''); this.staffLastName.set(''); this.staffDni.set(''); this.staffBirthDate.set(''); this.staffEmail.set(''); this.staffPassword.set('');
    this.staffCreated.set({ loginId: data.login_id, email: contactEmail });
    await this.loadStaff();
  }

  async addCompany(event: Event): Promise<void> {
    event.preventDefault(); if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.from('companies').insert({ name: this.companyName().trim() });
    this.busy.set(false);
    if (error) { this.error.set(error.code === '23505' ? 'Esta empresa ya está en el listado.' : error.message); return; }
    this.companyName.set(''); this.message.set('Empresa agregada al listado.'); await this.loadCompanies();
  }

  async toggleCompany(company: Company): Promise<void> {
    if (!this.auth.client) return;
    const { error } = await this.auth.client.from('companies').update({ active: !company.active }).eq('id', company.id);
    if (error) { this.error.set(error.message); return; }
    await this.loadCompanies();
  }

  startEditStaff(member: StaffMember): void {
    this.selectedStaffId.set(member.id);
    this.editingStaffId.set(member.id);
    this.editFirstName.set(member.first_name ?? '');
    this.editLastName.set(member.last_name ?? '');
    this.editDni.set(member.dni ?? '');
    this.editBirthDate.set(member.birth_date ?? '');
    this.editEmail.set(member.email ?? '');
    this.editCompanyId.set(member.company_id ?? '');
    this.editShift.set(member.shift);
    this.error.set(''); this.message.set('');
  }

  selectStaff(member: StaffMember): void {
    this.selectedStaffId.set(this.selectedStaffId() === member.id ? null : member.id);
    this.editingStaffId.set(null);
    this.historyStaffId.set(null);
    this.error.set(''); this.message.set('');
  }

  closeStaffDetails(): void {
    this.selectedStaffId.set(null); this.editingStaffId.set(null); this.historyStaffId.set(null);
  }

  cancelEditStaff(): void { this.editingStaffId.set(null); }

  async saveStaff(event: Event, member: StaffMember): Promise<void> {
    event.preventDefault();
    if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.functions.invoke('admin-update-staff', { body: {
      staff_id: member.id,
      first_name: this.editFirstName().trim(),
      last_name: this.editLastName().trim(),
      dni: this.editDni().trim(),
      birth_date: this.editBirthDate(),
      email: this.editEmail().trim(),
      company_id: this.editCompanyId(),
      shift: this.editShift(),
      active: member.active,
    } });
    this.busy.set(false);
    if (error) { this.error.set(await this.functionError(error)); return; }
    this.editingStaffId.set(null);
    this.message.set('Datos del personal actualizados.');
    await this.loadStaff();
  }

  async toggleStaff(member: StaffMember): Promise<void> {
    if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { data, error } = await this.auth.client.functions.invoke('admin-update-staff', { body: {
      action: 'set_active', staff_id: member.id, active: !member.active,
    } });
    this.busy.set(false);
    if (error) { this.error.set(await this.functionError(error)); return; }
    this.message.set(data?.access_linked === false
      ? 'Estado actualizado. Esta persona no tiene una cuenta de acceso vinculada.'
      : member.active ? 'Acceso deshabilitado.' : 'Acceso habilitado.');
    await this.loadStaff();
  }

  async toggleLocationRequirement(member: StaffMember): Promise<void> {
    if (!this.auth.client || !this.isAdmin()) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.functions.invoke('admin-update-staff', { body: {
      action: 'set_location_required', staff_id: member.id, location_required: !member.location_required,
    } });
    this.busy.set(false);
    if (error) { this.error.set(await this.functionError(error)); return; }
    this.message.set(!member.location_required
      ? `La ubicación será obligatoria para ${member.full_name}.`
      : `La ubicación ya no será obligatoria para ${member.full_name}.`);
    await this.loadStaff();
  }

  private async functionError(error: { message: string; context?: unknown }): Promise<string> {
    if (error.context instanceof Response) {
      try { return (await error.context.json() as { error?: string }).error ?? error.message; } catch { /* Keep the SDK message. */ }
    }
    return error.message;
  }

  async signIn(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    try {
      const selectedStaff = this.staff().find((member) => member.id === this.selectedLoginStaffId());
      if (!selectedStaff) throw new Error('Selecciona tu usuario para continuar.');
      if (!/^\d{6}$/.test(this.password())) throw new Error('El PIN debe tener exactamente 6 digitos.');
      const { data, error: resolveError } = await this.auth.client.functions.invoke('resolve-staff-login', { body: { staff_id: selectedStaff.id } });
      if (resolveError || !data?.email) {
        const message = resolveError ? await this.functionError(resolveError) : 'Esta persona todavía no tiene una cuenta de acceso vinculada. Contacta al administrador.';
        throw new Error(message);
      }
      const loginEmail = data.email;      const { error } = await this.auth.client.auth.signInWithPassword({ email: loginEmail, password: this.password() });
      if (error) throw error;
      const { data: { user } } = await this.auth.client.auth.getUser();
      const { data: profile } = await this.auth.client.from('profiles').select('role').eq('id', user?.id ?? '').maybeSingle();
      if (profile?.role !== 'user') {
        await this.auth.client.auth.signOut();
        throw new Error('Usa el acceso de administrador que aparece abajo.');
      }
    } catch (cause) { this.error.set(cause instanceof Error ? cause.message : 'No se pudo completar el acceso.'); }
    finally { this.busy.set(false); }
  }

  async signInAdmin(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.auth.client) return;
    this.busy.set(true); this.error.set('');
    try {
      const { error } = await this.auth.client.auth.signInWithPassword({ email: this.adminEmail().trim(), password: this.adminPassword() });
      if (error) throw error;
      const { data: { user } } = await this.auth.client.auth.getUser();
      const { data: profile } = await this.auth.client.from('profiles').select('role').eq('id', user?.id ?? '').maybeSingle();
      if (profile?.role !== 'admin') {
        await this.auth.client.auth.signOut();
        throw new Error('Esta cuenta no tiene permisos de administrador.');
      }
    } catch (cause) { this.error.set(cause instanceof Error ? cause.message : 'No se pudo completar el acceso de administrador.'); }
    finally { this.busy.set(false); }
  }

  async signOut(): Promise<void> {
    await this.auth.client?.auth.signOut();
    this.password.set(''); this.error.set(''); this.message.set('');
  }

  async setInitialPassword(event: Event): Promise<void> {
    event.preventDefault(); if (!this.auth.client) return;
    this.busy.set(true); this.error.set('');
    const userMetadata = this.session()?.user.user_metadata ?? {};
    const { error } = await this.auth.client.auth.updateUser({ password: this.password(), data: { ...userMetadata, must_set_password: false } });
    this.busy.set(false);
    if (error) { this.error.set(error.message); return; }
    this.password.set(''); this.needsPassword.set(false);
  }

  async inviteUser(event: Event): Promise<void> {
    event.preventDefault(); if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { data, error } = await this.auth.client.functions.invoke('admin-create-user', { body: { email: this.inviteEmail(), full_name: this.inviteName() } });
    this.busy.set(false);
    if (error) { this.error.set(error.message); return; }
    this.message.set(`Invitación enviada a ${this.inviteEmail()}.`); this.inviteEmail.set(''); this.inviteName.set('');
  }

  async publishUpdate(event: Event): Promise<void> {
    event.preventDefault(); if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.from('announcements').insert({ title: this.updateTitle(), body: this.updateBody(), progress: this.progress(), author_id: this.session()?.user.id });
    this.busy.set(false);
    if (error) { this.error.set(error.message); return; }
    this.updateTitle.set(''); this.updateBody.set(''); this.progress.set(0); this.message.set('Avance publicado.'); await this.loadWorkspace(this.session()!);
  }

  async addService(event: Event): Promise<void> {
    event.preventDefault(); if (!this.auth.client) return;
    this.busy.set(true); this.error.set(''); this.message.set('');
    const { error } = await this.auth.client.from('platform_services').insert({ name: this.newServiceName(), description: this.newServiceDescription() });
    this.busy.set(false);
    if (error) { this.error.set(error.message); return; }
    this.newServiceName.set(''); this.newServiceDescription.set(''); this.message.set('Servicio agregado.'); await this.loadWorkspace(this.session()!);
  }

  async toggleService(service: ServiceItem): Promise<void> {
    if (!this.auth.client) return;
    const { error } = await this.auth.client.from('platform_services').update({ active: !service.active }).eq('id', service.id);
    if (error) { this.error.set(error.message); return; }
    await this.loadWorkspace(this.session()!);
  }

  private async loadWorkspace(session: Session): Promise<void> {
    if (!this.auth.client) return;
    try {
    if (this.workspaceUserId !== session.user.id) {
      this.workspaceUserId = session.user.id;
      this.tab.set('overview');
    }
    const { data: profile, error: profileError } = await this.auth.client.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
    if (profileError) { this.error.set(`No se pudo validar el perfil en Supabase: ${profileError.message}`); return; }
    if (!profile) { this.error.set('La cuenta inició sesión, pero no tiene un perfil asociado. Contacta al administrador.'); return; }
    this.role.set(profile?.role === 'admin' ? 'admin' : 'user');
    if (profile?.role === 'user') {
      const { data: ownStaff, error: staffError } = await this.auth.client.from('my_staff_roster').select('id,full_name,shift').maybeSingle();
      if (staffError) { this.error.set(`No se pudo validar la ficha de personal: ${staffError.message}`); return; }
      this.ownStaffId.set(ownStaff?.id ?? null);
      this.ownShift.set(ownStaff?.shift ?? null);
      if (ownStaff) await this.selectShift(ownStaff.shift);
      else {
        this.selectedShift.set(null); this.staff.set([]);
        this.rosterError.set('Tu cuenta no está vinculada a un registro de personal. Contacta al administrador.');
      }
    } else { this.ownStaffId.set(null); this.ownShift.set(null); }
    const userCountRequest = profile.role === 'admin'
      ? this.auth.client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'user')
      : null;
    const [announcementResult, serviceResult, countResult] = await Promise.all([
      this.auth.client.from('announcements').select('id,title,body,progress,created_at').order('created_at', { ascending: false }).limit(8),
      this.auth.client.from('platform_services').select('id,name,description,active').order('created_at', { ascending: true }),
      userCountRequest ?? Promise.resolve(null),
    ]);
    if (announcementResult.error || serviceResult.error) {
      this.error.set(`No se pudieron cargar todos los datos del panel: ${announcementResult.error?.message ?? serviceResult.error?.message}`);
    }
    this.announcements.set((announcementResult.data ?? []) as Bulletin[]);
    this.services.set((serviceResult.data ?? []) as ServiceItem[]);
    if (profile?.role === 'admin') {
      if (countResult?.error) this.error.set(`No se pudo cargar el conteo de cuentas: ${countResult.error.message}`);
      this.userCount.set(countResult?.count ?? 0);
    }
    } catch (cause) {
      this.error.set(cause instanceof Error ? `No se pudo conectar con Supabase: ${cause.message}` : 'No se pudo cargar el panel desde Supabase. Revisa la conexión e inténtalo otra vez.');
    }
  }

  private async loadStaff(): Promise<void> {
    if (!this.auth.client) return;
    const { data, error } = await this.auth.client.from('staff_admin_directory').select('id,full_name,first_name,last_name,dni,birth_date,company,company_id,email,login_id,shift,active,location_required').order('shift').order('full_name');
    if (error) { this.error.set(`No se pudo cargar el personal: ${error.message}`); return; }
    this.staff.set((data ?? []) as StaffMember[]);
  }

  private async loadCompanies(): Promise<void> {
    if (!this.auth.client) return;
    const { data, error } = await this.auth.client.from('companies').select('id,name,active').order('name');
    if (error) { this.error.set(`No se pudieron cargar las empresas: ${error.message}`); return; }
    this.companies.set((data ?? []) as Company[]);
    if (!this.companies().some((company) => company.id === this.selectedCompanyId() && company.active)) {
      this.selectedCompanyId.set(this.companies().find((company) => company.active)?.id ?? '');
    }
  }

  private async loadAttendanceReport(): Promise<void> {
    if (!this.auth.client) return;
    const { data, error } = await this.auth.client.from('attendance')
      .select('id,staff_id,attendance_date,line_number,latitude,longitude,location_accuracy,confirmed,confirmed_at,recorded_by,created_at')
      .eq('attendance_date', this.attendanceDate())
      .order('created_at', { ascending: true });
    if (error) { this.error.set(error.message); return; }
    this.attendanceReport.set((data ?? []) as AttendanceRecord[]);
  }

  private async loadOwnProfile(): Promise<void> {
    if (!this.auth.client || !this.session()) return;
    const { data, error } = await this.auth.client.from('my_staff_profile')
      .select('first_name,last_name,dni,birth_date,contact_email').maybeSingle();
    if (error || !data) { this.error.set(error?.message ?? 'No se encontró tu ficha de personal.'); return; }
    const profile = data as OwnStaffProfile;
    this.ownProfile.set(profile);
    this.profileFirstName.set(profile.first_name ?? ''); this.profileLastName.set(profile.last_name ?? '');
    this.profileDni.set(profile.dni ?? ''); this.profileBirthDate.set(profile.birth_date ?? '');
    this.profileEmail.set(profile.contact_email ?? '');
  }

  private async loadOwnAttendanceHistory(): Promise<void> {
    if (!this.auth.client || !this.ownStaffId()) return;
    const pageSize = 1000;
    const records: AttendanceRecord[] = [];
    for (let offset = 0; ; offset += pageSize) {
      let query = this.auth.client.from('attendance').select('id,staff_id,attendance_date,line_number,created_at')
        .eq('staff_id', this.ownStaffId()!).order('attendance_date', { ascending: false }).range(offset, offset + pageSize - 1);
      if (this.tab() === 'report') {
        if (this.historyStart()) query = query.gte('attendance_date', this.historyStart());
        if (this.historyEnd()) query = query.lte('attendance_date', this.historyEnd());
      }
      const { data, error } = await query;
      if (error) { this.error.set(error.message); return; }
      records.push(...(data ?? []) as AttendanceRecord[]);
      if (!data || data.length < pageSize) break;
    }
    this.ownAttendanceHistory.set(records);
  }

  async filterOwnHistory(): Promise<void> {
    if (this.historyStart() && this.historyEnd() && this.historyStart() > this.historyEnd()) {
      this.error.set('La fecha inicial debe ser anterior a la fecha final.'); return;
    }
    this.error.set('');
    await this.loadOwnAttendanceHistory();
  }

  async confirmAttendance(record: AttendanceRecord): Promise<void> {
    if (!this.auth.client || !this.isAdmin() || record.confirmed) return;
    const confirmedAt = new Date().toISOString();
    const { error } = await this.auth.client.from('attendance').update({ confirmed: true, confirmed_at: confirmedAt }).eq('id', record.id);
    if (error) { this.error.set(error.message); return; }
    this.attendanceReport.update((rows) => rows.map((row) => row.id === record.id ? { ...row, confirmed: true, confirmed_at: confirmedAt } : row));
    this.message.set("Asistencia confirmada.");
  }

  async changeAttendanceDate(event: Event): Promise<void> {
    const date = this.inputValue(event);
    if (!date) return;
    this.attendanceDate.set(date);
    await this.loadAttendanceReport();
  }

  private formatCurrentTime(): string {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
  }

  private localDate(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
}
