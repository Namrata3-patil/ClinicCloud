// prescriptions.js (DEFINITIVE FINAL VERSION - Structure and Display Fixes)

// =========================================================
// 1. INITIAL SETUP & DOM ELEMENTS
// =========================================================

// Initialize Firebase
const db = firebase.firestore();
const auth = firebase.auth();

// DOM Elements (Initialized for global access)
const prescriptionsList = document.getElementById('prescriptions-list');
const addPrescriptionBtn = document.getElementById('add-prescription-btn');
const prescriptionModal = document.getElementById('prescription-modal');
const closePrescriptionModal = document.querySelector('#prescription-modal .close-modal');
const prescriptionForm = document.getElementById('prescription-form');
const prescriptionSearch = document.getElementById('prescription-search');
const medicationContainer = document.querySelector('.medication-container');
const addMedicationBtn = document.getElementById('add-medication-btn');


// =========================================================
// 2. HELPER FUNCTIONS (Placed first to avoid ReferenceErrors)
// =========================================================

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
function formatDateForInput(date) {
    return date.toISOString().split('T')[0];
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
function addMedicationItem(medication = {}, isFirst = false) {
    const medItem = document.createElement('div');
    medItem.className = 'medication-item';
    medItem.innerHTML = `
        <div class="form-row">
          <div class="form-group">
            <label for="medication-name">Medication${isFirst ? '*' : ''}</label>
            <input type="text" class="medication-name" value="${medication.name || ''}" ${isFirst ? 'required' : ''}>
          </div>
          <div class="form-group">
            <label for="medication-dosage">Dosage${isFirst ? '*' : ''}</label>
            <input type="text" class="medication-dosage" value="${medication.dosage || ''}" ${isFirst ? 'required' : ''}>
          </div>
        </div>
        <div class="form-group">
          <label for="medication-instructions">Instructions${isFirst ? '*' : ''}</label>
          <textarea class="medication-instructions" rows="2" ${isFirst ? 'required' : ''}>${medication.instructions || ''}</textarea>
        </div>
        ${isFirst ? '' : '<button type="button" class="btn-secondary remove-medication"><i class="fas fa-trash"></i> Remove</button>'}
    `;
    
    if(medicationContainer) medicationContainer.appendChild(medItem);
    
    if (!isFirst) {
        medItem.querySelector('.remove-medication').addEventListener('click', () => {
            medItem.remove();
        });
    }
}
function loadPatientsDropdown(selectedId = null) {
    const patientSelect = document.getElementById('prescription-patient');
    
    db.collection('patients').get().then((snapshot) => {
        patientSelect.innerHTML = '<option value="">Select Patient</option>';
        
        snapshot.forEach(doc => {
            const patient = doc.data();
            const option = document.createElement('option');
            option.value = doc.id;
            // FIX: Use the 'full name' field for display
            option.textContent = patient['full name'] || patient.email; 
            option.selected = selectedId === doc.id;
            patientSelect.appendChild(option);
        });
    });
}
function deletePrescription(prescriptionId) {
    if (confirm('Are you sure you want to delete this prescription?')) {
        db.collection('prescriptions').doc(prescriptionId).delete()
            .then(() => {
                alert('Prescription deleted successfully');
                loadPrescriptions();
            })
            .catch(error => {
                alert('Error deleting prescription: ' + error.message);
            });
    }
}
function printPrescription(prescriptionId) {
    db.collection('prescriptions').doc(prescriptionId).get().then((doc) => {
        const prescription = doc.data();
        
        // Use uid or patientId from prescription document
        const patientLookupId = prescription.uid || prescription.patientId; 
        
        db.collection('patients').doc(patientLookupId).get().then((patientDoc) => {
            const patient = patientDoc.data();
            const fullName = patient['full name'] || ""; 

            // Create print content (uses fullName)
            const printContent = `
                <div class="print-prescription">
                    <h2>ClinicCloud Prescription</h2>
                    <div class="prescription-header">
                        <div>
                            <strong>Patient:</strong> ${fullName}<br>
                            <strong>Date of Birth:</strong> ${patient.dob || 'N/A'}<br>
                            <strong>Gender:</strong> ${patient.gender || 'N/A'}
                        </div>
                        <div>
                            <strong>Date:</strong> ${formatDate(prescription.date.toDate())}<br>
                            <strong>Prescription ID:</strong> ${doc.id.substring(0, 8)}
                        </div>
                    </div>
                    </div>
            `;
            
            const printWindow = window.open('', '', 'width=800,height=600');
            printWindow.document.write(printContent);
            printWindow.document.close();
            printWindow.focus();
            printWindow.onload = function() {
                setTimeout(() => {
                    printWindow.print();
                    printWindow.close();
                }, 500);
            };
        });
    });
}


// =========================================================
// 3. MAIN FUNCTIONS (Loaders and Handlers)
// =========================================================

// Load Prescriptions
function loadPrescriptions(searchTerm = '') {
    const user = firebase.auth().currentUser;
    let query = db.collection('prescriptions').orderBy('date', 'desc').limit(50);
    
    if (user && user.email !== "doctor@clinic.com") {
        query = query.where('uid', '==', user.uid);
    }
    
    if (searchTerm) {
        query = query.where('search terms', 'array-contains', searchTerm.toLowerCase()); 
    }
    
    query.get().then((snapshot) => {
        prescriptionsList.innerHTML = '';
        
        if (snapshot.empty) {
            prescriptionsList.innerHTML = '<tr><td colspan="6" class="text-center">No prescriptions found</td></tr>';
            return;
        }
        
        snapshot.forEach(doc => {
            const prescription = doc.data();
            const prescriptionId = doc.id;
            const patientId = prescription.uid || prescription.patientId; // Use 'uid' if present
            
            // Get patient details
            db.collection('patients').doc(patientId).get().then((patientDoc) => {
                if (patientDoc.exists) {
                    const patient = patientDoc.data();
                    
                    const firstMed = prescription.medications && prescription.medications[0] ? prescription.medications[0] : {name: 'N/A', dosage: '', instructions: ''};
                    
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td>${formatDate(prescription.date.toDate())}</td>
                        <td>${patient['full name']}</td> <td>${firstMed.name}</td>
                        <td>${firstMed.dosage}</td>
                        <td>${firstMed.instructions.substring(0, 30)}${firstMed.instructions.length > 30 ? '...' : ''}</td>
                        <td class="action-btns">
                            <button class="btn-secondary action-btn view-prescription" data-id="${prescriptionId}">
                                <i class="fas fa-eye"></i> View
                            </button>
                            <button class="btn-danger action-btn delete-prescription" data-id="${prescriptionId}">
                                <i class="fas fa-trash"></i> Delete
                            </button>
                            <button class="btn-secondary action-btn print-prescription" data-id="${prescriptionId}">
                                <i class="fas fa-print"></i> Print
                            </button>
                        </td>
                    `;
                    
                    prescriptionsList.appendChild(tr);
                    
                    // Attach event listeners 
                    tr.querySelector('.view-prescription').addEventListener('click', (e) => {
                        viewPrescription(prescriptionId);
                    });
                    tr.querySelector('.delete-prescription').addEventListener('click', (e) => {
                        deletePrescription(prescriptionId);
                    });
                    tr.querySelector('.print-prescription').addEventListener('click', (e) => {
                        printPrescription(prescriptionId);
                    });
                }
            });
        });
    });
}

// View Prescription 
function viewPrescription(prescriptionId) { 
    // NOTE: This relies on your custom implementation to open the modal and fill data
    const prescriptionModal = document.getElementById('prescription-modal');
    prescriptionModal.style.display = 'flex';
}

// Add or Edit Prescription
function editPrescription(prescriptionId = null) {
    const modalTitle = document.getElementById('prescription-modal-title');
    
    // NOTE: This relies on your custom implementation to open the modal and fill data
    loadPatientsDropdown();
    if (!prescriptionId) {
        addMedicationItem({}, true); // Add empty medication row for new prescription
    }
    
    prescriptionModal.style.display = 'flex';
}

// Save Prescription (Event Listener)
prescriptionForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const prescriptionId = document.getElementById('prescription-id').value;
    const patientId = document.getElementById('prescription-patient').value;
    const date = document.getElementById('prescription-date').value;
    const notes = document.getElementById('prescription-notes').value;
    
    // Collect medications
    const medications = [];
    const medicationItems = medicationContainer.querySelectorAll('.medication-item');
    
    medicationItems.forEach(item => {
        medications.push({
            name: item.querySelector('.medication-name').value,
            dosage: item.querySelector('.medication-dosage').value,
            instructions: item.querySelector('.medication-instructions').value
        });
    });
    
    // Create search terms for better searching
    const searchTerms = [];
    medications.forEach(med => {
        searchTerms.push(med.name.toLowerCase());
    });
    
    // Get patient name for search terms
    db.collection('patients').doc(patientId).get().then((patientDoc) => {
        const patient = patientDoc.data();
        
        const fullName = patient['full name'] || ''; // Default to empty string if null
        
        const nameParts = fullName.split(' ');
        
        // Safely add name parts to searchTerms
        nameParts.forEach(part => {
            if (part) searchTerms.push(part.toLowerCase());
        });
        
        // Add the full name itself
        searchTerms.push(fullName.toLowerCase());
        
        const prescriptionData = {
            patientId,
            date: new Date(date),
            medications,
            notes,
            searchTerms,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };
        
        if (prescriptionId) {
            db.collection('prescriptions').doc(prescriptionId).update(prescriptionData)
                .then(() => {
                    alert('Prescription updated successfully');
                    prescriptionModal.style.display = 'none';
                    loadPrescriptions();
                })
                .catch(error => {
                    alert('Error updating prescription: ' + error.message);
                });
        } else {
            db.collection('prescriptions').add(prescriptionData)
                .then(() => {
                    alert('Prescription added successfully');
                    prescriptionModal.style.display = 'none';
                    loadPrescriptions();
                })
                .catch(error => {
                    alert('Error adding prescription: ' + error.message);
                });
        }
    });
});


// =========================================================
// 4. INITIALIZATION (Triggers the loading process)
// =========================================================

// Initialize Prescriptions Page
if (window.location.pathname.includes('prescriptions.html')) {
    document.addEventListener('DOMContentLoaded', () => {
        // NOTE: Auth check is crucial here for loadPrescriptions to work
        firebase.auth().onAuthStateChanged(user => {
            if (user) {
                loadPrescriptions();
                loadPatientsDropdown(); 
            }
        });

        // Event listeners attached here
        if (addPrescriptionBtn) {
            addPrescriptionBtn.addEventListener('click', () => editPrescription());
        }
        if (prescriptionSearch) {
            prescriptionSearch.addEventListener('input', (e) => {
                loadPrescriptions(e.target.value);
            });
        }
        if (closePrescriptionModal) {
            closePrescriptionModal.addEventListener('click', () => {
                prescriptionModal.style.display = 'none';
            });
        }
        if (addMedicationBtn) {
            addMedicationBtn.addEventListener('click', () => {
                addMedicationItem();
            });
        }
        window.addEventListener('click', (e) => {
             if (e.target === prescriptionModal) {
                 prescriptionModal.style.display = 'none';
             }
        });
        
    });
}