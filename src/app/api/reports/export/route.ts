import { NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { requireAdmin } from '@/lib/auth';
import { buildReportData } from '@/lib/reports';
import { getTashkentParts } from '@/lib/attendance';
import type { Locale } from '@/lib/i18n';

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const { workDate } = getTashkentParts();

    const fromDate = searchParams.get('from') || workDate;
    const toDate = searchParams.get('to') || workDate;
    const locale: Locale = searchParams.get('lang') === 'uz' ? 'uz' : 'ru';

    const report = buildReportData(fromDate, toDate, locale);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Офис-CRM';
    workbook.created = new Date();

    const isUz = locale === 'uz';

    // Sheet 1: Сводка / Umumiy
    const summarySheet = workbook.addWorksheet(isUz ? 'Umumiy' : 'Сводка');
    summarySheet.columns = [
      { header: isUz ? 'Xodim' : 'Сотрудник', key: 'employeeName', width: 28 },
      { header: isUz ? 'Ishlagan kunlari' : 'Дней на работе', key: 'daysWorked', width: 18 },
      { header: isUz ? 'Kechikishlar soni' : 'Опозданий (раз)', key: 'lateCount', width: 18 },
      { header: isUz ? 'Ofisda' : 'Часов в офисе', key: 'inOfficeText', width: 20 },
      { header: isUz ? 'Ofisdan tashqarida' : 'Часов вне офиса', key: 'outOfOfficeText', width: 22 },
    ];

    for (const row of report.summary) {
      summarySheet.addRow({
        employeeName: row.employeeName,
        daysWorked: row.daysWorked,
        lateCount: row.lateCount,
        inOfficeText: row.inOfficeText,
        outOfOfficeText: row.outOfOfficeText,
      });
    }

    styleSheet(summarySheet);

    // Sheet 2: По дням / Kunlar bo'yicha
    const dailySheet = workbook.addWorksheet(isUz ? "Kunlar bo'yicha" : 'По дням');
    dailySheet.columns = [
      { header: isUz ? 'Sana' : 'Дата', key: 'workDate', width: 15 },
      { header: isUz ? 'Xodim' : 'Сотрудник', key: 'employeeName', width: 28 },
      { header: isUz ? 'Kelish vaqti' : 'Время прихода', key: 'checkInTime', width: 16 },
      { header: isUz ? 'Ketish vaqti' : 'Время ухода', key: 'checkOutTime', width: 16 },
      { header: isUz ? 'Kechikish (daq)' : 'Опоздание (мин)', key: 'lateMinutes', width: 18 },
      { header: isUz ? 'Ofisda' : 'Часов в офисе', key: 'inOfficeText', width: 20 },
      { header: isUz ? 'Ofisdan tashqarida' : 'Часов вне офиса', key: 'outOfOfficeText', width: 22 },
    ];

    for (const row of report.daily) {
      dailySheet.addRow({
        workDate: row.workDate,
        employeeName: row.employeeName,
        checkInTime: row.checkInTime,
        checkOutTime: row.checkOutTime,
        lateMinutes: row.lateMinutes,
        inOfficeText: row.inOfficeText,
        outOfOfficeText: row.outOfOfficeText,
      });
    }

    styleSheet(dailySheet);

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `office-crm-report-${fromDate}_${toDate}.xlsx`;

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }
    console.error('GET /api/reports/export error:', err);
    return NextResponse.json({ error: 'SERVER_ERROR' }, { status: 500 });
  }
}

function styleSheet(sheet: ExcelJS.Worksheet) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const headerRow = sheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF312E81' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF4F46E5' } },
      bottom: { style: 'thin', color: { argb: 'FF4F46E5' } },
      left: { style: 'thin', color: { argb: 'FF4F46E5' } },
      right: { style: 'thin', color: { argb: 'FF4F46E5' } },
    };
  });

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.height = 22;
    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 || colNumber === 2 ? 'left' : 'center',
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (rowNumber % 2 === 0) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
    });
  });
}
