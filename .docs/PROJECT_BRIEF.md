# HireLens - AI CV Screening & Candidate Tracker

## 1. Muc Tieu

HireLens la he thong ho tro HR/Recruiter loc CV bang AI.

He thong cho phep HR tao Job/JD, upload nhieu CV ung vien, trich xuat noi dung CV, phan tich muc do phu hop giua CV va JD, tom tat nhanh ung vien, xep hang ung vien theo diem phu hop, sau do HR dua ra quyet dinh: Shortlist, Interview, Reject hoac Hold.

Core flow:

```text
JD + many resumes -> AI screening -> candidate ranking -> HR decision
```

## 2. Nguoi Dung Chinh

### HR / Recruiter

HR dung he thong de:

- Tao vi tri tuyen dung.
- Nhap JD va yeu cau cong viec.
- Upload nhieu CV.
- Xem danh sach ung vien da duoc AI danh gia.
- Xem tom tat CV.
- Xem match score.
- Xem ky nang phu hop va ky nang con thieu.
- Xem goi y cau hoi phong van.
- Quyet dinh ung vien co phu hop de phong van hay khong.
- Ghi chu noi bo ve ung vien.

### Admin

Admin dung he thong de:

- Quan ly tai khoan HR/Recruiter.
- Xem tong quan he thong.

Admin co the de phase sau neu MVP can gon.

## 3. Van De Can Giai Quyet

HR thuong nhan rat nhieu CV cho mot vi tri tuyen dung. Viec doc tung CV, so sanh voi JD, ghi chu, danh gia va chon ung vien phong van mat nhieu thoi gian.

He thong giup HR:

- Giam thoi gian doc CV thu cong.
- Tom tat nhanh tung ung vien.
- So sanh CV voi JD mot cach co cau truc.
- Xep hang ung vien theo muc do phu hop.
- Co giai thich ro vi sao ung vien phu hop hoac khong phu hop.
- Ra quyet dinh nhanh hon nhung van giu quyen quyet dinh cuoi cung cho HR.

## 4. Pham Vi MVP

MVP nho nhat nhung van du CV-ready:

1. HR dang nhap.
2. HR tao Job/JD.
3. HR upload nhieu CV cho mot Job.
4. He thong luu CV.
5. He thong parse CV thanh text.
6. He thong tao Candidate va Application.
7. AI phan tich CV theo JD.
8. AI tao summary, score, recommendation, matched skills, missing skills.
9. HR xem danh sach ung vien duoc xep hang.
10. HR mo chi tiet ung vien.
11. HR ghi chu.
12. HR quyet dinh Shortlist / Interview / Reject / Hold.

Khong lam trong MVP:

- Khong train lai model that.
- Khong can he thong email.
- Khong can calendar phong van.
- Khong can payment.
- Khong can multi-company phuc tap.
- Khong can ATS qua lon.
- Khong can chatbot.

## 5. Input - Process - Output

### Input

Du lieu HR nhap:

- Job title.
- Department.
- Job description.
- Required skills.
- Nice-to-have skills.
- Experience level.
- Minimum years of experience.
- Resume files PDF/DOCX.
- HR notes.
- HR decision.
- HR feedback ve ket qua AI.

Du lieu tu CV:

- Full name.
- Email.
- Phone.
- Location.
- Education.
- Work experience.
- Skills.
- Projects.
- Certifications.
- Languages.
- Raw parsed text.

Du lieu he thong tu sinh:

- Upload time.
- Uploaded by.
- Parse status.
- AI evaluation status.
- Application status.
- Created at / updated at.

### Process

He thong xu ly:

1. Luu Job/JD.
2. Upload va luu CV.
3. Parse CV thanh text.
4. Trich thong tin ung vien.
5. Tao Candidate.
6. Tao Application noi Candidate voi Job.
7. AI phan tich CV dua tren JD.
8. AI tao match score.
9. AI tao summary.
10. AI trich matched skills va missing skills.
11. AI tao recommendation.
12. AI goi y cau hoi phong van.
13. He thong xep hang ung vien theo score.
14. HR xem ket qua.
15. HR dua quyet dinh va ghi chu.

### Output

He thong tra cho HR:

- Candidate ranking list.
- Match score 0-100.
- Recommendation: Strong Fit / Potential Fit / Not Fit.
- Resume summary.
- Matched skills.
- Missing skills.
- Strengths.
- Weaknesses.
- Reasoning / explanation.
- Suggested interview questions.
- Application status.
- HR decision.
- Dashboard overview.

## 6. Main Business Flow

1. HR dang nhap.
2. HR tao Job.
3. HR nhap JD, required skills, nice-to-have skills, level.
4. HR upload nhieu CV cho Job.
5. He thong luu file CV.
6. He thong parse CV thanh text.
7. He thong tao Candidate neu chua co.
8. He thong tao Application cho Candidate trong Job do.
9. AI danh gia tung Application.
10. HR xem danh sach ung vien da ranking.
11. HR loc theo Strong Fit / Potential Fit / Not Fit.
12. HR mo Application Detail.
13. HR xem summary, score, matched skills, missing skills, reasoning.
14. HR xem cau hoi phong van goi y.
15. HR chon Shortlist / Interview / Reject / Hold.
16. HR them recruiter note.

## 7. Design Principles

- Application la bang trung tam.
- Candidate khong so huu match score.
- Score phu thuoc vao Job/JD, nen score nam o Application hoac AiEvaluation.
- AI khong ra quyet dinh tuyen dung cuoi cung.
- HR luon co quyen override AI.
- AI output phai co cau truc, khong chi luu text tho.
- MVP khong claim la train lai AI model.

