// DOM Elements
const totalPatientsEl = document.getElementById('total-patients');
const todayAppointmentsEl = document.getElementById('today-appointments');
const totalPrescriptionsEl = document.getElementById('total-prescriptions');
const upcomingAppointmentsList = document.getElementById('upcoming-appointments-list');

// Initialize Firebase
const db = firebase.firestore();

// Load Dashboard Stats
function loadDashboardStats() {
  // Total Patients
  db.collection('patients').get().then((snapshot) => {
    totalPatientsEl.textContent = snapshot.size;
  });
  
  // Today's Appointments
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  db.collection('appointments')
    .where('date', '>=', today)
    .where('date', '<=', new Date(today.getTime() + 24 * 60 * 60 * 1000))
    .get()
    .then((snapshot) => {
      todayAppointmentsEl.textContent = snapshot.size;
    });
  
  // Total Prescriptions
  db.collection('prescriptions').get().then((snapshot) => {
    totalPrescriptionsEl.textContent = snapshot.size;
  });
  
  // Upcoming Appointments (next 7 days)
  const nextWeek = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
  
  db.collection('appointments')
    .where('date', '>=', today)
    .where('date', '<=', nextWeek)
    .orderBy('date')
    .limit(5)
    .get()
    .then((snapshot) => {
      upcomingAppointmentsList.innerHTML = '';
      
      if (snapshot.empty) {
        upcomingAppointmentsList.innerHTML = '<p class="text-muted">No upcoming appointments</p>';
        return;
      }
      
      snapshot.forEach(doc => {
        const appointment = doc.data();
        const patientId = appointment.patientId;
        
        // Get patient details
        db.collection('patients').doc(patientId).get().then((patientDoc) => {
          const patient = patientDoc.data();
          
          const appointmentEl = document.createElement('div');
          appointmentEl.className = 'appointment-item';
          appointmentEl.innerHTML = `
            <div class="appointment-info">
              <h4>${patient.firstName} ${patient.lastName}</h4>
              <p>${formatDate(appointment.date.toDate())} at ${formatTime(appointment.date.toDate())}</p>
              <p class="appointment-reason">${appointment.reason}</p>
            </div>
            <div class="appointment-status ${getStatusClass(appointment.status)}">
              ${appointment.status}
            </div>
          `;
          
          upcomingAppointmentsList.appendChild(appointmentEl);
        });
      });
    });
}

// Helper Functions
function formatDate(date) {
  return date.toLocaleDateString('en-US', { 
    weekday: 'short', 
    year: 'numeric', 
    month: 'short', 
    day: 'numeric' 
  });
}

function formatTime(date) {
  return date.toLocaleTimeString('en-US', { 
    hour: '2-digit', 
    minute: '2-digit' 
  });
}

function getStatusClass(status) {
  switch(status.toLowerCase()) {
    case 'scheduled': return 'status-scheduled';
    case 'confirmed': return 'status-confirmed';
    case 'cancelled': return 'status-cancelled';
    case 'completed': return 'status-completed';
    default: return '';
  }
}

// Initialize Dashboard
if (window.location.pathname.includes('index.html')) {
  document.addEventListener('DOMContentLoaded', loadDashboardStats);
}