import { describe, it, expect } from "vitest";
import {
  cleanParsedText,
  extractCandidateInfo,
  extractNameFromFileName,
  findNameInText,
  isUnknownName,
} from "@/domain/resume-parsing";

describe("cleanParsedText", () => {
  it("chuyen CRLF -> LF va trim cuoi dong (giu thut dau dong)", () => {
    const out = cleanParsedText("a\r\n b \r\n  c  ");
    expect(out).toBe("a\n b\n  c");
  });

  it("gop 3+ dong trong -> 1 va trim hai dau", () => {
    const out = cleanParsedText("\n\n\n  hello\n\n\n\nworld  \n\n");
    expect(out).toBe("hello\n\nworld");
  });

  it("gioi han do dai toi da", () => {
    const out = cleanParsedText("x".repeat(1000), 100);
    expect(out.length).toBe(100);
  });
});

describe("isUnknownName", () => {
  it("nhan dien placeholder", () => {
    expect(isUnknownName("Unknown Candidate")).toBe(true);
    expect(isUnknownName("unknown candidate")).toBe(true);
    expect(isUnknownName("")).toBe(true);
    expect(isUnknownName("n/a")).toBe(true);
  });
  it("khong nhan nham ten that", () => {
    expect(isUnknownName("Nguyen Van A")).toBe(false);
    expect(isUnknownName("Tran Thi B")).toBe(false);
  });
});

describe("extractCandidateInfo - fullName (P1.1)", () => {
  it("ten that viet HOA -> HIGH", () => {
    const info = extractCandidateInfo("NGUYEN VAN A\nHo Chi Minh, Viet Nam\nEmail: a@x.com");
    expect(info.fullName).toEqual({ value: "NGUYEN VAN A", confidence: "HIGH" });
  });

  it("ten Title Case -> HIGH", () => {
    const info = extractCandidateInfo("Nguyen Tien Dat\nEmail: dat@x.com");
    expect(info.fullName).toEqual({ value: "Nguyen Tien Dat", confidence: "HIGH" });
  });

  it("cat suffix job title: 'TRAN HAI PHI YEN AI Intern' -> ten", () => {
    const info = extractCandidateInfo("TRAN HAI PHI YEN AI Intern\nEmail: t@x.com");
    expect(info.fullName).toEqual({ value: "TRAN HAI PHI YEN", confidence: "HIGH" });
  });

  it("cat suffix domain: 'THÂN VĨNH TRỌNG DATA SCIENCE INTERN' -> ten", () => {
    const info = extractCandidateInfo("THÂN VĨNH TRỌNG DATA SCIENCE INTERN\nEmail: t@x.com");
    expect(info.fullName).toEqual({ value: "THÂN VĨNH TRỌNG", confidence: "HIGH" });
  });

  it("dong chi co job title khong phai ten (regression review)", () => {
    expect(extractCandidateInfo("Backend Developer Intern\nEmail: a@x.com").fullName).toBeUndefined();
    expect(extractCandidateInfo("Business Analyst Intern").fullName).toBeUndefined();
    expect(extractCandidateInfo("Tester Intern").fullName).toBeUndefined();
  });

  it("dong ky nang khong phai ten (regression review)", () => {
    expect(extractCandidateInfo("Effective Communication").fullName).toBeUndefined();
    expect(extractCandidateInfo("Teamwork\nProblem-solving").fullName).toBeUndefined();
  });

  it("ten thanh pho khong phai ten nguoi", () => {
    expect(extractCandidateInfo("Ho Chi Minh\nEmail: a@x.com").fullName).toBeUndefined();
    expect(extractCandidateInfo("Ha Noi").fullName).toBeUndefined();
  });

  it("dia chi 'TP.Hồ Chí Minh' khong phai ten (real CV regression)", () => {
    const info = extractCandidateInfo(
      "53/78 đường số 4,Bình Tân,\nTP.Hồ Chí Minh\nAddress :\nEmail: a@x.com",
    );
    expect(info.fullName).toBeUndefined();
    expect(extractCandidateInfo("Thành phố Hồ Chí Minh").fullName).toBeUndefined();
  });

  it("artifact pdfjs 'C O N T A C T   S O F T' khong phai ten", () => {
    const info = extractCandidateInfo("C O N T A C T   S O F T\nTeamwork");
    expect(info.fullName).toBeUndefined();
  });

  it("dong chua so khong phai ten", () => {
    const info = extractCandidateInfo("PHONE: 0775-740-390\n\n123 Main St");
    expect(info.fullName).toBeUndefined();
    expect(info.phone).toEqual({ value: "0775740390", confidence: "HIGH" });
  });
});

describe("extractCandidateInfo - contact (P1.3)", () => {
  it("email lowercased + HIGH", () => {
    const info = extractCandidateInfo("Email: A.Nguyen@Example.COM");
    expect(info.email).toEqual({ value: "a.nguyen@example.com", confidence: "HIGH" });
  });

  it("chuan hoa +84 ve dang 0", () => {
    const info = extractCandidateInfo("Phone: +84 912 345 678\nMot so dong khac");
    expect(info.phone).toEqual({ value: "0912345678", confidence: "HIGH" });
  });

  it("linkedin normalized -> HIGH", () => {
    const info = extractCandidateInfo("linkedin.com/in/nguyen-tien-dat\nEmail: a@x.com");
    expect(info.linkedinUrl).toEqual({
      value: "https://www.linkedin.com/in/nguyen-tien-dat",
      confidence: "HIGH",
    });
  });

  it("github normalized -> HIGH", () => {
    const info = extractCandidateInfo("github.com/ntdat\nEmail: a@x.com");
    expect(info.githubUrl).toEqual({
      value: "https://github.com/ntdat",
      confidence: "HIGH",
    });
  });

  it("portfolio: URL dau tien khong phai linkedin/github -> MEDIUM", () => {
    const info = extractCandidateInfo(
      "Portfolio: https://ntdat.dev\nGitHub: github.com/ntdat",
    );
    expect(info.portfolioUrl).toEqual({
      value: "https://ntdat.dev",
      confidence: "MEDIUM",
    });
  });

  it("location chi nhan khi co label Address/Location/địa chỉ -> HIGH", () => {
    const info = extractCandidateInfo("Địa chỉ: 123 Nguyen Hue, Q.1, TP.HCM\nEmail: a@x.com");
    expect(info.location).toEqual({
      value: "123 Nguyen Hue, Q.1, TP.HCM",
      confidence: "HIGH",
    });
    expect(extractCandidateInfo("Ho Chi Minh\nEmail: a@x.com").location).toBeUndefined();
  });

  it("khong co thong tin lien lac -> undefined", () => {
    const info = extractCandidateInfo("Van ban CV chi co mo ta kinh nghiem");
    expect(info.email).toBeUndefined();
    expect(info.phone).toBeUndefined();
    expect(info.fullName).toBeUndefined();
  });
});

describe("extractNameFromFileName (quy uoc dat ten file)", () => {
  it("dang <Ten_Khong_Dau>_CV.pdf", () => {
    expect(extractNameFromFileName("Than_Vinh_Trong_CV.pdf")).toEqual({
      value: "Than Vinh Trong",
      confidence: "HIGH",
    });
  });

  it("dang <ViTri>_<Ten_Khong_Dau>.pdf (loc token vi tri)", () => {
    expect(extractNameFromFileName("Frontend_Engineer_Than_Vinh_Trong.pdf")).toEqual({
      value: "Than Vinh Trong",
      confidence: "HIGH",
    });
    expect(extractNameFromFileName("Data Analyst - Tran Hai Phi Yen.docx")).toEqual({
      value: "Tran Hai Phi Yen",
      confidence: "HIGH",
    });
  });

  it("bo loc version/nam/duoi ten file", () => {
    expect(extractNameFromFileName("Nguyen_Van_A_CV_2026_final.pdf")).toEqual({
      value: "Nguyen Van A",
      confidence: "HIGH",
    });
    expect(extractNameFromFileName("Le_Van_C_updated.docx")).toEqual({
      value: "Le Van C",
      confidence: "HIGH",
    });
  });

  it("ten noi lien camelCase (file that: NguyenTienDat_AIEngineer_cv.pdf)", () => {
    expect(extractNameFromFileName("NguyenTienDat_AIEngineer_cv.pdf")).toEqual({
      value: "Nguyen Tien Dat",
      confidence: "HIGH",
    });
    expect(extractNameFromFileName("2026_AI Course_ThanVinhTrong.pdf")).toEqual({
      value: "Than Vinh Trong",
      confidence: "HIGH",
    });
  });

  it("ten file khong co ten -> undefined", () => {
    expect(extractNameFromFileName("cv.pdf")).toBeUndefined();
    expect(extractNameFromFileName("resume.pdf")).toBeUndefined();
    expect(extractNameFromFileName("c8a281da-df1e-4f66-bd6c-a386bfb08c0f.pdf")).toBeUndefined();
  });
});

describe("findNameInText (tim ten co dau trong CV tu ten khong dau)", () => {
  it("tim dong ten viet HOA co dau", () => {
    const found = findNameInText("THÂN VĨNH TRỌNG\nDATA SCIENCE INTERN", "than vinh trong");
    expect(found?.value).toBe("THÂN VĨNH TRỌNG");
  });

  it("tim dong ten Title Case khong dau", () => {
    const found = findNameInText("Nguyen Van A\nEmail: a@x.com", "nguyen van a");
    expect(found?.value).toBe("Nguyen Van A");
  });

  it("khoi phuc ten co dau tu artifact pdfjs tach chu", () => {
    const found = findNameInText(
      "THÂN V Ĩ NH TR Ọ NG\nDATA SCIENCE INTERN",
      "than vinh trong",
    );
    expect(found?.value).toBe("THÂN VĨNH TRỌNG");
  });

  it("khong tim thay -> undefined", () => {
    expect(findNameInText("DATA SCIENCE INTERN\nPython", "than vinh trong")).toBeUndefined();
  });
});
