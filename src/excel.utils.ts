const MS_PER_DAY = 86_400_000

/** The serial number 0. Excel counts a February 29, 1900 that did not exist, so the dates are right from March 1, 1900. */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)

class ExcelUtils {
  /**
   * Converts an Excel serial number to a JavaScript Date object.
   *
   * @param {number} serial
   * @returns {Date} Date object representing the date corresponding to the given Excel serial number.
   *
   */
  static excelSerialToDate(serial: number): Date {
    const days = Math.floor(serial)
    const timeOfDay = Math.round((serial - days) * MS_PER_DAY)

    return new Date(EXCEL_EPOCH + days * MS_PER_DAY + timeOfDay)
  }
}

/* node:coverage disable */
export { ExcelUtils }
